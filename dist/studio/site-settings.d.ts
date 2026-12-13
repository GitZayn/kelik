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
export type PermalinkStructure = "postname" | "date-postname" | "plain";
export declare const PERMALINK_STRUCTURES: {
    id: PermalinkStructure;
    label: string;
    example: string;
    hint: string;
}[];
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
export declare const SITE_SETTINGS_DEFAULTS: SiteSettings;
export declare const DATE_FORMATS: {
    id: string;
    label: string;
}[];
export declare const COMMON_TIMEZONES: string[];
export declare function validateSiteSettings(settings: SiteSettings): string[];
/**
 * Apply settings to one page source: HEAD LANGUAGE is set, and
 * the robots meta follows hideFromSearch (added when hidden,
 * removed when visible — only the exact Studio-managed value is
 * removed, an owner's own robots meta is left alone unless it
 * is the noindex one Studio wrote).
 */
export declare function applySiteSettingsToSource(source: string, settings: SiteSettings): string;
/** Coerce untrusted JSON into site settings. */
export declare function parseSiteSettings(value: unknown): SiteSettings;
