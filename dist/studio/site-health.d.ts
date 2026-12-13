/**
 * Kelik Studio — Site health screen model: SSL, domain, database,
 * backups, version and security checks with plain-English alerts.
 * Pure and browser-safe.
 *
 * Honesty rule: a check that cannot be verified from the facts
 * given reports "unknown" with what to connect — it never fakes
 * a pass. Callers supply measured facts (from Studio state, the
 * owner's backend, or values the owner confirms); this module
 * judges them and explains every alert in English with the fix.
 */
export type HealthLevel = "pass" | "warn" | "fail" | "unknown";
export interface HealthCheck {
    id: string;
    group: "SSL & domain" | "Database" | "Backups" | "Version" | "Security" | "Content";
    level: HealthLevel;
    /** Short English headline, e.g. "SSL certificate expires soon". */
    title: string;
    /** What was found, in plain English. */
    detail: string;
    /** The exact next step ("" when passing). */
    fix: string;
}
export interface SiteHealthFacts {
    /** Public domain, e.g. "example.co.uk" ("" = not set). */
    domain: string;
    /** Whether the live site answers over https (null = not checked). */
    httpsOk: boolean | null;
    /** SSL certificate expiry ISO date (null = unknown). */
    sslExpiresAt: string | null;
    /** Whether www redirects to the main domain (null = unknown). */
    wwwRedirectOk: boolean | null;
    /** Database kind in use: "local" | "github" | "supabase" | "mysql" | "postgres" | "" */
    databaseKind: string;
    /** Last successful database connection/sync ISO time (null = never/unknown). */
    databaseLastOkAt: string | null;
    /** Last backup/export ISO time (null = none known). */
    lastBackupAt: string | null;
    /** Kelik version this Studio runs. */
    currentVersion: string;
    /** Latest published Kelik version (null = could not check). */
    latestVersion: string | null;
    /** Compile errors across pages right now. */
    compileErrors: number;
    /** Pages whose forms cannot deliver (no endpoint/key). */
    unconnectedForms: number;
    /** Pages missing a title or meta description. */
    seoGaps: number;
    /** Whether sitemap.xml + robots.txt are part of the publish set. */
    sitemapReady: boolean | null;
    /** Secret-looking strings found in page source. */
    secretsInSource: number;
    /** Owner/team accounts without two-factor sign-in (null = unknown). */
    accountsWithoutMfa: number | null;
}
export interface SiteHealthReport {
    checks: HealthCheck[];
    counts: Record<HealthLevel, number>;
    /** 0-100 over known checks only; unknowns are excluded, not passed. */
    score: number | null;
    /** Fail + warn checks, worst first — the alert list. */
    alerts: HealthCheck[];
    summary: string;
}
export declare function siteHealth(facts: SiteHealthFacts, now?: Date): SiteHealthReport;
/** Scan page sources for secret-looking values (health input). */
export declare function countSecretsInSource(sources: string[]): number;
