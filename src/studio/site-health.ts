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

function daysBetween(from: Date, toIso: string): number | null {
  const to = new Date(toIso);
  if (Number.isNaN(to.getTime())) return null;
  return Math.floor((to.getTime() - from.getTime()) / (24 * 3600 * 1000));
}

function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map((n) => Number(n) || 0);
  const pb = b.replace(/^v/, "").split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function siteHealth(facts: SiteHealthFacts, now: Date = new Date()): SiteHealthReport {
  const checks: HealthCheck[] = [];
  const add = (check: HealthCheck) => checks.push(check);

  /* SSL & domain */
  if (!facts.domain.trim()) {
    add({
      id: "domain", group: "SSL & domain", level: "warn",
      title: "No custom domain set",
      detail: "This website has no domain recorded in Studio, so visitors may only reach it through a hosting address.",
      fix: "Open Settings → Custom domain, enter your domain and copy the DNS records into your domain provider.",
    });
  } else if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(facts.domain.trim())) {
    add({
      id: "domain", group: "SSL & domain", level: "fail",
      title: "Domain looks wrong",
      detail: `“${facts.domain}” is not a valid domain name, so DNS and SSL checks cannot run against it.`,
      fix: "Enter the domain without https:// or paths, for example example.co.uk.",
    });
  } else {
    add({
      id: "domain", group: "SSL & domain", level: "pass",
      title: "Domain set",
      detail: `This website's domain is ${facts.domain.trim()}.`,
      fix: "",
    });
  }

  if (facts.httpsOk === null) {
    add({
      id: "https", group: "SSL & domain", level: "unknown",
      title: "HTTPS not checked yet",
      detail: "Studio has not confirmed that the live site answers securely over https.",
      fix: "Publish the site, then open it in a browser and confirm the padlock shows. Hosting issues the SSL certificate once DNS resolves.",
    });
  } else if (!facts.httpsOk) {
    add({
      id: "https", group: "SSL & domain", level: "fail",
      title: "Site is not answering over HTTPS",
      detail: "Visitors will see a “not secure” warning, and browsers may block forms and payments.",
      fix: "Check DNS points at your hosting, wait for the SSL certificate to be issued, then re-publish. Do not share the http address.",
    });
  } else {
    add({
      id: "https", group: "SSL & domain", level: "pass",
      title: "HTTPS working",
      detail: "The live site answers over https, so visitor connections are encrypted.",
      fix: "",
    });
  }

  const sslDays = facts.sslExpiresAt ? daysBetween(now, facts.sslExpiresAt) : null;
  if (facts.sslExpiresAt === null || sslDays === null) {
    add({
      id: "ssl-expiry", group: "SSL & domain", level: "unknown",
      title: "SSL expiry date unknown",
      detail: "The certificate expiry date is not recorded, so Studio cannot warn before it runs out.",
      fix: "Most hosting renews SSL automatically. Confirm auto-renew is on in your hosting panel, then record the expiry date here.",
    });
  } else if (sslDays < 0) {
    add({
      id: "ssl-expiry", group: "SSL & domain", level: "fail",
      title: "SSL certificate has expired",
      detail: `The certificate expired ${Math.abs(sslDays)} day(s) ago. Browsers will warn every visitor away.`,
      fix: "Renew the certificate in your hosting panel now, or re-issue it after fixing DNS. This is urgent.",
    });
  } else if (sslDays <= 21) {
    add({
      id: "ssl-expiry", group: "SSL & domain", level: "warn",
      title: "SSL certificate expires soon",
      detail: `The certificate runs out in ${sslDays} day(s) (${facts.sslExpiresAt}).`,
      fix: "Confirm auto-renew is enabled in your hosting panel; if it is manual, renew this week.",
    });
  } else {
    add({
      id: "ssl-expiry", group: "SSL & domain", level: "pass",
      title: "SSL certificate healthy",
      detail: `The certificate is valid for another ${sslDays} day(s).`,
      fix: "",
    });
  }

  if (facts.domain.trim() && facts.wwwRedirectOk === false) {
    add({
      id: "www", group: "SSL & domain", level: "warn",
      title: "www address does not redirect",
      detail: `www.${facts.domain.trim()} does not send visitors to the main domain, splitting search rankings and confusing customers.`,
      fix: "Add the www DNS record shown in Settings → Custom domain and enable the redirect in your hosting.",
    });
  } else if (facts.domain.trim() && facts.wwwRedirectOk === true) {
    add({
      id: "www", group: "SSL & domain", level: "pass",
      title: "www redirects correctly",
      detail: "Both the www and main addresses land on the same website.",
      fix: "",
    });
  }

  /* Database */
  if (!facts.databaseKind.trim()) {
    add({
      id: "database", group: "Database", level: "warn",
      title: "No database connected",
      detail: "Logins, orders, bookings and form enquiries have nowhere permanent to live yet — Studio is in local mode on this device only.",
      fix: "Open the Database screen and connect the website's own database before taking real orders or bookings.",
    });
  } else if (facts.databaseKind === "local") {
    add({
      id: "database", group: "Database", level: "warn",
      title: "Database is local to this device",
      detail: "Data saved in local mode exists only in this browser. Clearing browser data would lose it, and visitors cannot share it.",
      fix: "Connect a real database (Database screen) before going live with orders, bookings or accounts.",
    });
  } else {
    const ageDays = facts.databaseLastOkAt ? daysBetween(new Date(facts.databaseLastOkAt), now.toISOString()) : null;
    if (ageDays === null) {
      add({
        id: "database", group: "Database", level: "unknown",
        title: "Database connection not verified",
        detail: `A ${facts.databaseKind} database is selected, but no successful connection is recorded.`,
        fix: "Open the Database screen and run the connection test; fix any error it reports before publishing.",
      });
    } else if (ageDays > 7) {
      add({
        id: "database", group: "Database", level: "warn",
        title: "Database not reached recently",
        detail: `The last successful database connection was ${ageDays} day(s) ago.`,
        fix: "Run the connection test in the Database screen. If it fails, check the database is running and credentials have not changed.",
      });
    } else {
      add({
        id: "database", group: "Database", level: "pass",
        title: "Database connected",
        detail: `The website's ${facts.databaseKind} database answered recently.`,
        fix: "",
      });
    }
  }

  /* Backups */
  const backupAge = facts.lastBackupAt ? daysBetween(new Date(facts.lastBackupAt), now.toISOString()) : null;
  if (backupAge === null) {
    add({
      id: "backup", group: "Backups", level: "fail",
      title: "No backup recorded",
      detail: "If this device or the hosting fails, there is no known copy to restore the website from.",
      fix: "Export the project now (Export button) and keep the file somewhere safe. Repeat after every big change.",
    });
  } else if (backupAge > 30) {
    add({
      id: "backup", group: "Backups", level: "warn",
      title: "Backup is old",
      detail: `The last backup/export was ${backupAge} day(s) ago; recent changes would be lost in a failure.`,
      fix: "Export the project again and store the file outside this device.",
    });
  } else if (backupAge > 7) {
    add({
      id: "backup", group: "Backups", level: "warn",
      title: "Backup due soon",
      detail: `The last backup/export was ${backupAge} day(s) ago.`,
      fix: "Export the project this week, especially after content or price changes.",
    });
  } else {
    add({
      id: "backup", group: "Backups", level: "pass",
      title: "Backup is recent",
      detail: `The last backup/export was ${backupAge} day(s) ago.`,
      fix: "",
    });
  }

  /* Version */
  if (facts.latestVersion === null) {
    add({
      id: "version", group: "Version", level: "unknown",
      title: "Update check unavailable",
      detail: `This Studio runs Kelik ${facts.currentVersion}; the latest version could not be checked (offline or not recorded).`,
      fix: "Reconnect and open Settings to check for updates. Studio keeps working either way.",
    });
  } else if (compareVersions(facts.latestVersion, facts.currentVersion) > 0) {
    add({
      id: "version", group: "Version", level: "warn",
      title: "Kelik update available",
      detail: `Kelik ${facts.latestVersion} is available; this Studio runs ${facts.currentVersion}. Updates carry fixes and new screens.`,
      fix: "Back up first, then update with: npm install -g kelik@latest (hosted Studio updates on deploy). Your website data is not touched.",
    });
  } else {
    add({
      id: "version", group: "Version", level: "pass",
      title: "Kelik is up to date",
      detail: `This Studio runs Kelik ${facts.currentVersion}, the latest known version.`,
      fix: "",
    });
  }

  /* Security */
  if (facts.secretsInSource > 0) {
    add({
      id: "secrets", group: "Security", level: "fail",
      title: "Secret found in page source",
      detail: `${facts.secretsInSource} secret-looking value(s) sit in page source, where every visitor can read them.`,
      fix: "Remove the secret from the page, revoke/rotate it with the provider, and keep secrets only in your backend environment.",
    });
  } else {
    add({
      id: "secrets", group: "Security", level: "pass",
      title: "No secrets in page source",
      detail: "Page source carries no secret-looking values.",
      fix: "",
    });
  }

  if (facts.accountsWithoutMfa === null) {
    add({
      id: "mfa", group: "Security", level: "unknown",
      title: "Two-factor sign-in not checked",
      detail: "Studio does not know whether every team account uses two-factor sign-in.",
      fix: "Ask each team member to enable two-factor sign-in on their account; the owner account matters most.",
    });
  } else if (facts.accountsWithoutMfa > 0) {
    add({
      id: "mfa", group: "Security", level: "warn",
      title: "Accounts without two-factor sign-in",
      detail: `${facts.accountsWithoutMfa} account(s) can sign in with only a password. A leaked password would hand over the website.`,
      fix: "Enable two-factor sign-in for those accounts before giving them publish or shop access.",
    });
  } else {
    add({
      id: "mfa", group: "Security", level: "pass",
      title: "Two-factor sign-in on",
      detail: "Every known account uses two-factor sign-in.",
      fix: "",
    });
  }

  if (facts.unconnectedForms > 0) {
    add({
      id: "forms", group: "Security", level: "warn",
      title: "Forms that cannot deliver",
      detail: `${facts.unconnectedForms} form(s) have no working endpoint, so enquiries would be lost. The form tells visitors honestly instead of faking success.`,
      fix: "Connect each form to your email service or backend endpoint in the Forms screen.",
    });
  }

  /* Content */
  if (facts.compileErrors > 0) {
    add({
      id: "compile", group: "Content", level: "fail",
      title: "Pages with build errors",
      detail: `${facts.compileErrors} build error(s) stop pages publishing cleanly.`,
      fix: "Open Diagnostics, fix each error (many have one-click fixes), then publish again.",
    });
  } else {
    add({
      id: "compile", group: "Content", level: "pass",
      title: "Pages build cleanly",
      detail: "Every page compiles with no errors.",
      fix: "",
    });
  }

  if (facts.seoGaps > 0) {
    add({
      id: "seo", group: "Content", level: "warn",
      title: "Search gaps on pages",
      detail: `${facts.seoGaps} page(s) are missing a title or meta description.`,
      fix: "Open the SEO screen and fill the gaps; it checks every page for you.",
    });
  }

  if (facts.sitemapReady === false) {
    add({
      id: "sitemap", group: "Content", level: "warn",
      title: "Sitemap/robots not in publish set",
      detail: "Search engines find pages slower without sitemap.xml and robots.txt.",
      fix: "Generate both in the SEO screen and include them when you publish.",
    });
  } else if (facts.sitemapReady === true) {
    add({
      id: "sitemap", group: "Content", level: "pass",
      title: "Sitemap and robots ready",
      detail: "sitemap.xml and robots.txt are part of the publish set.",
      fix: "",
    });
  }

  const counts: Record<HealthLevel, number> = { pass: 0, warn: 0, fail: 0, unknown: 0 };
  for (const check of checks) counts[check.level] += 1;
  const known = counts.pass + counts.warn + counts.fail;
  const score = known === 0 ? null : Math.round(((counts.pass + counts.warn * 0.5) / known) * 100);
  const rank: Record<HealthLevel, number> = { fail: 0, warn: 1, unknown: 2, pass: 3 };
  const alerts = checks
    .filter((c) => c.level === "fail" || c.level === "warn")
    .sort((a, b) => rank[a.level] - rank[b.level]);
  const summary =
    counts.fail > 0
      ? `${counts.fail} problem(s) need attention now, ${counts.warn} warning(s), ${counts.unknown} check(s) still unknown.`
      : counts.warn > 0
        ? `No critical problems. ${counts.warn} warning(s) to tidy, ${counts.unknown} check(s) still unknown.`
        : counts.unknown > 0
          ? `Everything checked is healthy. ${counts.unknown} check(s) are still unknown — connect them to be sure.`
          : "Everything checked is healthy.";
  return { checks, counts, score, alerts, summary };
}

/** Scan page sources for secret-looking values (health input). */
export function countSecretsInSource(sources: string[]): number {
  const patterns = [
    /sk_live_[A-Za-z0-9]{8,}/g,
    /ghp_[A-Za-z0-9]{20,}/g,
    /github_pat_[A-Za-z0-9_]{20,}/g,
    /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
  ];
  let count = 0;
  for (const source of sources)
    for (const pattern of patterns) count += (source.match(pattern) ?? []).length;
  return count;
}
