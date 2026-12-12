/**
 * Studio operations (spec 3.18): SMTP settings model, update
 * check, and the domain setup wizard — pure logic Studio renders.
 *
 * Privacy hard rule: SMTP passwords, like every secret, live only
 * in the merchant's own backend/hosting environment (named env
 * vars below), never in site files, Studio storage, or Kelik.
 * This module validates settings and builds requests; sending
 * mail and switching versions happen in the merchant's backend /
 * on the owner's machine, verify-gated with rollback.
 */

import { containsSecretKey } from "../shop.js";

/* ---------------- SMTP settings + email model ---------------- */

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  fromName: string;
  fromEmail: string;
  /** Backend endpoint that sends mail with env-held credentials. */
  endpoint: string;
}

export const SMTP_ENV_VARS = [
  "KELIK_SMTP_HOST",
  "KELIK_SMTP_PORT",
  "KELIK_SMTP_USER",
  "KELIK_SMTP_PASSWORD",
  "KELIK_MAIL_FROM",
] as const;

export function validateSmtpSettings(s: SmtpSettings): string[] {
  const errors: string[] = [];
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(s.host.trim())) errors.push("SMTP host must be a hostname such as smtp.example.co.uk");
  if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) errors.push("SMTP port must be a whole number (587 for STARTTLS, 465 for SSL)");
  if (!s.username.trim()) errors.push("SMTP username is required (the password stays in your backend environment, never here)");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.fromEmail.trim())) errors.push("From email must be a valid email address");
  if (s.endpoint && !/^https:\/\//.test(s.endpoint.trim())) errors.push("Mail endpoint must be an https URL on your own backend");
  const joined = [s.host, s.username, s.fromName, s.fromEmail, s.endpoint].join(" ");
  if (containsSecretKey(joined)) errors.push("A secret key was pasted into SMTP settings — secrets belong only in your backend/hosting environment");
  return errors;
}

/** Env block the merchant sets on their backend (password filled there). */
export function smtpEnvBlock(s: SmtpSettings): string {
  return [
    `KELIK_SMTP_HOST=${s.host.trim()}`,
    `KELIK_SMTP_PORT=${s.port}`,
    `KELIK_SMTP_USER=${s.username.trim()}`,
    "KELIK_SMTP_PASSWORD=<set this only in your backend/hosting environment>",
    `KELIK_MAIL_FROM=${s.fromName.trim()} <${s.fromEmail.trim()}>`,
  ].join("\n");
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  kind: "test" | "team-invite" | "order-confirmation";
}

export function testEmailMessage(s: SmtpSettings, to: string): MailMessage {
  return {
    to: to.trim().toLowerCase(),
    subject: `Kelik test email from ${s.fromName.trim() || s.fromEmail.trim()}`,
    text: "This is a test email from your Kelik Studio SMTP settings. If it arrived, order confirmations and team invites can use the same route.",
    kind: "test",
  };
}

export function teamInviteMessage(siteName: string, email: string, role: string, acceptUrl: string): MailMessage {
  return {
    to: email.trim().toLowerCase(),
    subject: `You are invited to help with ${siteName}`,
    text: `You have been invited as ${role} for ${siteName}. Accept the invite and set your own password here: ${acceptUrl}\nYour password is stored only by this site's own backend — never by Kelik.`,
    kind: "team-invite",
  };
}

export function orderConfirmationMessage(email: string, orderId: string, total: string, method: string): MailMessage {
  return {
    to: email.trim().toLowerCase(),
    subject: `Order ${orderId} confirmed — ${total}`,
    text: `Thank you. Order ${orderId} (${method}) totalling ${total} is confirmed. We will email again when it ships.`,
    kind: "order-confirmation",
  };
}

/**
 * Send via the merchant's own backend endpoint. Without an
 * endpoint this refuses honestly instead of pretending to send.
 */
export async function sendMailViaBackend(
  s: SmtpSettings,
  message: MailMessage,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; detail: string }> {
  const errors = validateSmtpSettings(s);
  if (errors.length > 0) return { ok: false, detail: errors.join("; ") };
  if (!s.endpoint.trim()) {
    return {
      ok: false,
      detail: "No mail endpoint connected yet. Set the SMTP env vars on your backend and add its https mail endpoint here — Kelik never sends from a central server and never holds your SMTP password.",
    };
  }
  try {
    const res = await fetchFn(s.endpoint.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    return res.ok
      ? { ok: true, detail: `Sent to ${message.to} through your backend.` }
      : { ok: false, detail: `Your mail backend answered ${res.status}. Check its SMTP env vars and try again.` };
  } catch {
    return { ok: false, detail: "Could not reach your mail endpoint. Check the URL and that the backend is running." };
  }
}

/* ---------------- Update check ---------------- */

export function compareKelikVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}

export interface UpdateStatus {
  current: string;
  latest: string | null;
  available: boolean;
  command: string;
  changelogUrl: string;
  /** Verify-gated switch: what must pass before the new version serves. */
  switchPlan: string[];
}

export function updateStatus(current: string, latest: string | null): UpdateStatus {
  return {
    current,
    latest,
    available: latest !== null && compareKelikVersions(latest, current) > 0,
    command: "npm update -g kelik",
    changelogUrl: "https://github.com/GitZayn/kelik/blob/main/CHANGELOG.md",
    switchPlan: [
      "Install the new version beside the current one (site content and data are separate layers and stay untouched).",
      "Rebuild the site and run the full verify gate with the new version.",
      "Only switch when verify passes; if it fails, stay on the current version and show the failing checks.",
      "Keep the previous version available for one-click rollback from Publish history.",
    ],
  };
}

/** Live latest-version lookup (npm registry); null when offline. */
export async function fetchLatestVersion(fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchFn("https://registry.npmjs.org/kelik/latest", {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: unknown };
    return typeof data.version === "string" ? data.version : null;
  } catch {
    return null;
  }
}

/* ---------------- Domain setup wizard ---------------- */

export interface DnsRecord {
  type: "A" | "CNAME" | "TXT";
  host: string;
  value: string;
  purpose: string;
}

export function normaliseDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
}

export function isValidDomain(domain: string): boolean {
  return /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/.test(domain);
}

/**
 * Exact records to copy into the domain provider. Host targets
 * come from the owner's hosting; SPF/DKIM values come from their
 * mail provider — placeholders are labelled, never invented.
 */
export function domainDnsRecords(
  domainRaw: string,
  target: { cnameTarget?: string; aRecord?: string; spf?: string; dkimHost?: string; dkimValue?: string },
): DnsRecord[] {
  const domain = normaliseDomain(domainRaw);
  const records: DnsRecord[] = [];
  if (target.aRecord) {
    records.push({ type: "A", host: "@", value: target.aRecord, purpose: `${domain} points at your hosting` });
  }
  if (target.cnameTarget) {
    records.push({ type: "CNAME", host: "www", value: target.cnameTarget, purpose: `www.${domain} points at your hosting (redirects to ${domain})` });
    records.push({ type: "CNAME", host: "admin", value: target.cnameTarget, purpose: `admin.${domain} opens your Studio admin` });
  }
  records.push({
    type: "TXT",
    host: "@",
    value: target.spf ?? "v=spf1 include:<your-mail-provider> -all",
    purpose: "SPF — lets your mail provider send order and invite email (replace the placeholder with your provider's value)",
  });
  records.push({
    type: "TXT",
    host: target.dkimHost ?? "default._domainkey",
    value: target.dkimValue ?? "v=DKIM1; k=rsa; p=<paste the public key from your mail provider>",
    purpose: "DKIM — signs your email so it lands in inboxes (paste your provider's public key)",
  });
  return records;
}

export interface PropagationResult {
  host: string;
  type: string;
  found: string[];
  ok: boolean;
}

/** Live propagation check through DNS-over-HTTPS. */
export async function checkPropagation(
  host: string,
  type: string,
  fetchFn: typeof fetch = fetch,
): Promise<PropagationResult> {
  try {
    const res = await fetchFn(
      `https://dns.google/resolve?name=${encodeURIComponent(host)}&type=${encodeURIComponent(type)}`,
      { headers: { Accept: "application/dns-json" } },
    );
    if (!res.ok) return { host, type, found: [], ok: false };
    const data = (await res.json()) as { Answer?: { data?: string }[] };
    const found = (data.Answer ?? []).map((a) => a.data ?? "").filter(Boolean);
    return { host, type, found, ok: found.length > 0 };
  } catch {
    return { host, type, found: [], ok: false };
  }
}

/* ---------------- Media variant grouping ---------------- */

/**
 * Group responsive variants under their original photo, even
 * when the asset manifest is missing: `photo-480.webp`,
 * `photo-960.jpg` belong to `photo.jpg` (any original extension).
 */
export function groupMediaVariants(paths: string[]): { original: string; variants: string[] }[] {
  const sorted = [...paths].sort();
  const variantOf = new Map<string, string>();
  for (const path of sorted) {
    const m = /^(.*)-(\d+)\.(webp|jpg|jpeg|png)$/i.exec(path);
    if (!m) continue;
    const base = m[1] as string;
    const original = sorted.find(
      (p) => p !== path && new RegExp("^" + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\.(jpg|jpeg|png|webp)$", "i").test(p),
    );
    if (original) variantOf.set(path, original);
  }
  const groups = new Map<string, string[]>();
  for (const path of sorted) {
    const owner = variantOf.get(path);
    if (owner) {
      const list = groups.get(owner) ?? [];
      list.push(path);
      groups.set(owner, list);
    } else if (!groups.has(path)) {
      groups.set(path, groups.get(path) ?? []);
    }
  }
  return [...groups.entries()].map(([original, variants]) => ({ original, variants: variants.sort() }));
}
