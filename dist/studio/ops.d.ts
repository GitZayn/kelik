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
export declare const SMTP_ENV_VARS: readonly ["KELIK_SMTP_HOST", "KELIK_SMTP_PORT", "KELIK_SMTP_USER", "KELIK_SMTP_PASSWORD", "KELIK_MAIL_FROM"];
export declare function validateSmtpSettings(s: SmtpSettings): string[];
/** Env block the merchant sets on their backend (password filled there). */
export declare function smtpEnvBlock(s: SmtpSettings): string;
export interface MailMessage {
    to: string;
    subject: string;
    text: string;
    kind: "test" | "team-invite" | "order-confirmation";
}
export declare function testEmailMessage(s: SmtpSettings, to: string): MailMessage;
export declare function teamInviteMessage(siteName: string, email: string, role: string, acceptUrl: string): MailMessage;
export declare function orderConfirmationMessage(email: string, orderId: string, total: string, method: string): MailMessage;
/**
 * Send via the merchant's own backend endpoint. Without an
 * endpoint this refuses honestly instead of pretending to send.
 */
export declare function sendMailViaBackend(s: SmtpSettings, message: MailMessage, fetchFn?: typeof fetch): Promise<{
    ok: boolean;
    detail: string;
}>;
export declare function compareKelikVersions(a: string, b: string): number;
export interface UpdateStatus {
    current: string;
    latest: string | null;
    available: boolean;
    command: string;
    changelogUrl: string;
    /** Verify-gated switch: what must pass before the new version serves. */
    switchPlan: string[];
}
export declare function updateStatus(current: string, latest: string | null): UpdateStatus;
/** Live latest-version lookup (npm registry); null when offline. */
export declare function fetchLatestVersion(fetchFn?: typeof fetch): Promise<string | null>;
export interface DnsRecord {
    type: "A" | "CNAME" | "TXT";
    host: string;
    value: string;
    purpose: string;
}
export declare function normaliseDomain(raw: string): string;
export declare function isValidDomain(domain: string): boolean;
/**
 * Exact records to copy into the domain provider. Host targets
 * come from the owner's hosting; SPF/DKIM values come from their
 * mail provider — placeholders are labelled, never invented.
 */
export declare function domainDnsRecords(domainRaw: string, target: {
    cnameTarget?: string;
    aRecord?: string;
    spf?: string;
    dkimHost?: string;
    dkimValue?: string;
}): DnsRecord[];
export interface PropagationResult {
    host: string;
    type: string;
    found: string[];
    ok: boolean;
}
/** Live propagation check through DNS-over-HTTPS. */
export declare function checkPropagation(host: string, type: string, fetchFn?: typeof fetch): Promise<PropagationResult>;
/**
 * Group responsive variants under their original photo, even
 * when the asset manifest is missing: `photo-480.webp`,
 * `photo-960.jpg` belong to `photo.jpg` (any original extension).
 */
export declare function groupMediaVariants(paths: string[]): {
    original: string;
    variants: string[];
}[];
