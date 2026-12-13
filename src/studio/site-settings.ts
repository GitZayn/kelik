/**
 * Kelik Studio — Site settings screen model (shared, browser-safe).
 *
 * The general settings an owner expects in one place: site
 * title/tagline/language, homepage choice, search visibility,
 * date format and timezone, and the permalink structure (the
 * redirects manager lives in permalinks.ts). Settings are stored
 * in kelik.json `siteTools.settings`; applying writes the parts
 * that belong in page source (HEAD LANGUAGE, robots meta when
 * the site is hidden from search) into every page, and the
 * homepage choice is recorded for the build (the page list
 * order/entry in kelik.json is updated by the caller through
 * the existing pages model — see site-tools.ts).
 */

import { applyHeadFooterToSource, headFooterFromSource } from "./head-footer-pure.js";
import { quoteKelik } from "./source-blocks.js";

export type PermalinkStructure = "postname" | "date-postname" | "plain";

export const PERMALINK_STRUCTURES: { id: PermalinkStructure; label: string; example: string; hint: string }[] = [
  {
    id: "postname",
    label: "Page name",
    example: "about.html · blog/my-post.html",
    hint: "Short, readable addresses. Recommended.",
  },
  {
    id: "date-postname",
    label: "Date + name (blog)",
    example: "blog/2026/12/my-post.html",
    hint: "Blog posts carry their date. Pages keep their name.",
  },
  {
    id: "plain",
    label: "Plain",
    example: "page-2.html · blog/post-3.html",
    hint: "Numbered addresses. Changing to this later breaks shared links — redirects are created for you.",
  },
];

export interface SiteSettings {
  title: string;
  tagline: string;
  /** HEAD LANGUAGE value, e.g. "English". */
  language: string;
  /** IANA timezone name, e.g. "Europe/London". */
  timezone: string;
  dateFormat: string;
  /** Page file shown as the homepage, "" = the project entry. */
  homepageFile: string;
  /** True = ask search engines not to index (robots noindex). */
  hideFromSearch: boolean;
  permalinkStructure: PermalinkStructure;
  /** Admin email for notifications (never a password). */
  adminEmail: string;
}

export const SITE_SETTINGS_DEFAULTS: SiteSettings = {
  title: "",
  tagline: "",
  language: "English",
  timezone: "Europe/London",
  dateFormat: "d MMMM yyyy",
  homepageFile: "",
  hideFromSearch: false,
  permalinkStructure: "postname",
  adminEmail: "",
};

export const DATE_FORMATS: { id: string; label: string }[] = [
  { id: "d MMMM yyyy", label: "13 December 2026" },
  { id: "dd/MM/yyyy", label: "13/12/2026" },
  { id: "MM/dd/yyyy", label: "12/13/2026" },
  { id: "yyyy-MM-dd", label: "2026-12-13" },
];

export const COMMON_TIMEZONES = [
  "Europe/London", "Europe/Dublin", "Europe/Paris", "Europe/Berlin",
  "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles",
  "Asia/Karachi", "Asia/Dubai", "Asia/Kolkata", "Australia/Sydney", "Pacific/Auckland", "UTC",
];

export function validateSiteSettings(settings: SiteSettings): string[] {
  const problems: string[] = [];
  if (settings.title.length > 120) problems.push("Site title is too long (120 characters max).");
  if (settings.tagline.length > 200) problems.push("Tagline is too long (200 characters max).");
  if (settings.language.trim() === "" || settings.language.length > 60 || /["\n]/.test(settings.language)) {
    problems.push("Site language must be a plain language name like English.");
  }
  if (!/^[A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?$/.test(settings.timezone) && settings.timezone !== "UTC") {
    problems.push("Timezone must be a name like Europe/London.");
  }
  if (!DATE_FORMATS.some((f) => f.id === settings.dateFormat)) {
    problems.push("Choose one of the date formats offered.");
  }
  if (!PERMALINK_STRUCTURES.some((p) => p.id === settings.permalinkStructure)) {
    problems.push("Choose one of the permalink structures offered.");
  }
  if (settings.adminEmail.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.adminEmail.trim())) {
    problems.push("That admin email address does not look right.");
  }
  if (settings.homepageFile !== "" && !/^[a-z0-9][a-z0-9\-._\/]*\.kelik$/i.test(settings.homepageFile)) {
    problems.push("The homepage choice does not look like a page file.");
  }
  return problems;
}

/**
 * Apply settings to one page source: HEAD LANGUAGE is set, and
 * the robots meta follows hideFromSearch (added when hidden,
 * removed when visible — only the exact Studio-managed value is
 * removed, an owner's own robots meta is left alone unless it
 * is the noindex one Studio wrote).
 */
export function applySiteSettingsToSource(source: string, settings: SiteSettings): string {
  const problems = validateSiteSettings(settings);
  if (problems.length > 0) throw new Error(problems[0]);
  let out = source;
  const lines = out.split("\n");
  const languageAt = lines.findIndex((l) => /^\s*LANGUAGE\s+"/.test(l));
  if (languageAt !== -1) {
    const indent = /^(\s*)/.exec(lines[languageAt] as string)?.[1] ?? "    ";
    lines[languageAt] = `${indent}LANGUAGE ${quoteKelik(settings.language.trim())}`;
    out = lines.join("\n");
  } else {
    const headAt = lines.findIndex((l) => /^\s*HEAD\s*$/.test(l));
    if (headAt !== -1) {
      lines.splice(headAt + 1, 0, `    LANGUAGE ${quoteKelik(settings.language.trim())}`);
      out = lines.join("\n");
    }
  }

  const data = headFooterFromSource(out);
  const robots = data.meta.filter((m) => m.key.toLowerCase() === "robots");
  const studioRobots = robots.some((m) => m.content.trim().toLowerCase() === "noindex,nofollow");
  if (settings.hideFromSearch && !studioRobots) {
    data.meta = [
      ...data.meta.filter((m) => m.key.toLowerCase() !== "robots"),
      { kind: "name", key: "robots", content: "noindex,nofollow" },
    ];
    out = applyHeadFooterToSource(out, data);
  } else if (!settings.hideFromSearch && studioRobots) {
    data.meta = data.meta.filter(
      (m) => !(m.key.toLowerCase() === "robots" && m.content.trim().toLowerCase() === "noindex,nofollow"),
    );
    out = applyHeadFooterToSource(out, data);
  }
  return out;
}

/** Coerce untrusted JSON into site settings. */
export function parseSiteSettings(value: unknown): SiteSettings {
  const out: SiteSettings = { ...SITE_SETTINGS_DEFAULTS };
  if (value === null || typeof value !== "object") return out;
  const r = value as Record<string, unknown>;
  const str = (key: keyof SiteSettings, max: number) => {
    if (typeof r[key] === "string") (out[key] as string) = (r[key] as string).slice(0, max);
  };
  str("title", 120);
  str("tagline", 200);
  str("language", 60);
  str("timezone", 60);
  str("dateFormat", 40);
  str("homepageFile", 300);
  str("adminEmail", 200);
  if (typeof r.hideFromSearch === "boolean") out.hideFromSearch = r.hideFromSearch;
  if (PERMALINK_STRUCTURES.some((p) => p.id === r.permalinkStructure)) {
    out.permalinkStructure = r.permalinkStructure as PermalinkStructure;
  }
  return out;
}
