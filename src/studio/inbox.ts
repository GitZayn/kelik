/**
 * Kelik CMS/Studio — Form inbox (3.20): site form enquiries with
 * reply status (new / replied / done), role-gated like the orders
 * inbox. Pure and browser-safe, like src/studio/shop.ts.
 *
 * Where enquiries come from — honestly, never faked:
 * - "local": rows the published site saved in this browser
 *   (kelik-enquiries-*), the same local-mode pattern as orders.
 *   They exist only on this device.
 * - "backend": rows fetched from the owner's own backend (the
 *   form endpoint / DATA table API the site already posts to).
 *   Kelik stores no enquiry or customer data centrally; a
 *   Web3Forms form delivers to the owner's email inbox and
 *   cannot be read back into Studio, and the UI says so.
 *
 * Role checks use TEAM_PERMISSIONS (src/shop.ts): managing the
 * inbox needs the dedicated "manage-enquiries" action (owner +
 * editor; viewer is read-only).
 * With a backend connected the same matrix is enforced
 * server-side; local mode only hides what a server would refuse.
 */

import { walkBody } from "../ast.js";
import { pageForms } from "../forms.js";
import { parse } from "../parser.js";
import { teamCan, type TeamMember } from "../shop.js";

export type EnquiryStatus = "new" | "replied" | "done";
export const ENQUIRY_STATUSES: EnquiryStatus[] = ["new", "replied", "done"];

export type EnquirySource = "local" | "backend";

export interface FormEnquiry {
  id: string;
  /** ISO timestamp the enquiry was received. */
  createdAt: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  /** Every submitted field, verbatim (name → value). */
  fields: Record<string, string>;
  /** Page path / form name the enquiry came from, when known. */
  form: string;
  status: EnquiryStatus;
  source: EnquirySource;
  /** ISO timestamp the status last changed, when known. */
  statusAt?: string;
  statusBy?: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function isStatus(value: unknown): value is EnquiryStatus {
  return value === "new" || value === "replied" || value === "done";
}

/**
 * Normalise one raw row (local storage entry, backend JSON row or
 * DATA-table record) into a FormEnquiry. Field names are matched
 * case-insensitively for name/email/phone/message; every field is
 * kept verbatim in `fields`. Unknown statuses become "new" —
 * never silently "done".
 */
export function normaliseEnquiry(raw: unknown, source: EnquirySource): FormEnquiry {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const nested =
    row.fields && typeof row.fields === "object"
      ? (row.fields as Record<string, unknown>)
      : {};
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...nested, ...row })) {
    if (["id", "createdAt", "created_at", "status", "source", "form", "fields",
      "statusAt", "statusBy"].includes(key)) continue;
    if (value !== null && typeof value === "object") continue;
    fields[key] = text(value);
  }
  const pick = (...names: string[]): string => {
    for (const name of names) {
      const hit = Object.entries(fields).find(
        ([key, value]) => key.toLowerCase() === name && value.trim() !== "",
      );
      if (hit) return hit[1];
    }
    return "";
  };
  const createdAt = text(row.createdAt ?? row.created_at ?? row.date);
  return {
    id: text(row.id) || `${source}-${createdAt || "unknown"}-${pick("email") || pick("name")}`,
    createdAt: createdAt || new Date(0).toISOString(),
    name: pick("name", "fullname", "full_name"),
    email: pick("email"),
    phone: pick("phone", "tel", "telephone", "mobile"),
    message: pick("message", "enquiry", "details", "notes"),
    fields,
    form: text(row.form ?? row.page),
    status: isStatus(row.status) ? row.status : "new",
    source,
    ...(text(row.statusAt) ? { statusAt: text(row.statusAt) } : {}),
    ...(text(row.statusBy) ? { statusBy: text(row.statusBy) } : {}),
  };
}

/** Inbox rows, newest first, optionally filtered. */
export function formInbox(
  enquiries: FormEnquiry[],
  filter: { status?: EnquiryStatus; query?: string } = {},
): FormEnquiry[] {
  const query = (filter.query ?? "").trim().toLowerCase();
  return [...enquiries]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((enquiry) => {
      if (filter.status && enquiry.status !== filter.status) return false;
      if (query === "") return true;
      const haystack = [
        enquiry.name, enquiry.email, enquiry.phone, enquiry.message, enquiry.form,
        ...Object.values(enquiry.fields),
      ].join(" ").toLowerCase();
      return haystack.includes(query);
    });
}

export function enquiryCounts(
  enquiries: FormEnquiry[],
): Record<EnquiryStatus, number> {
  const counts: Record<EnquiryStatus, number> = { new: 0, replied: 0, done: 0 };
  for (const enquiry of enquiries) counts[enquiry.status] += 1;
  return counts;
}

function assertCanManageEnquiries(actor: TeamMember): void {
  if (!teamCan(actor.role, "manage-enquiries")) {
    throw new Error(
      `Role "${actor.role}" is read-only and cannot change enquiry status`,
    );
  }
}

/**
 * Change one enquiry's reply status. Viewer is refused (the same
 * throw the orders inbox uses); owner/editor succeed. Returns a
 * new list; the input is never mutated.
 */
export function setEnquiryStatus(
  enquiries: FormEnquiry[],
  actor: TeamMember,
  enquiryId: string,
  status: EnquiryStatus,
  now: string = new Date().toISOString(),
): FormEnquiry[] {
  assertCanManageEnquiries(actor);
  if (!isStatus(status)) throw new Error(`"${status}" is not an enquiry status`);
  if (!enquiries.some((enquiry) => enquiry.id === enquiryId)) {
    throw new Error(`Enquiry "${enquiryId}" was not found`);
  }
  return enquiries.map((enquiry) =>
    enquiry.id === enquiryId
      ? { ...enquiry, status, statusAt: now, statusBy: actor.email }
      : enquiry,
  );
}

/** Honest label for where the rows on screen actually live. */
export function enquirySourceLabel(source: EnquirySource, count: number): string {
  return source === "backend"
    ? `Live backend — ${count} enquir${count === 1 ? "y" : "ies"} read from your own backend just now. Kelik stores nothing centrally.`
    : `Local mode — ${count} enquir${count === 1 ? "y" : "ies"} saved in this browser only. Enquiries sent on the live site go to your form endpoint (your email or your backend), not to Kelik; connect your backend below to read them here.`;
}

/* ---------------- What the site's forms actually do ---------------- */

export interface SiteFormInfo {
  page: string;
  kind: "form" | "dataform";
  /** Endpoint host the form POSTs to, or null when not connected. */
  host: string | null;
  web3forms: boolean;
  configured: boolean;
  /** DATA table name for DATAFORMs. */
  table?: string;
  /** Plain-language delivery note for the inbox screen. */
  note: string;
}

/**
 * Inventory the forms declared across the site's pages, from the
 * same form model the compiler uses (src/forms.ts), so the inbox
 * can say exactly where live enquiries go — including the honest
 * "Web3Forms delivers to email; Studio cannot read it back".
 */
export function siteForms(
  pages: { name: string; source: string }[],
): SiteFormInfo[] {
  const found: SiteFormInfo[] = [];
  for (const page of pages) {
    const { ast } = parse(page.source);
    if (ast === null) continue;
    for (const { config } of pageForms(ast)) {
      let host: string | null = null;
      if (config.endpoint !== null) {
        try {
          host = new URL(config.endpoint).host;
        } catch {
          host = null;
        }
      }
      found.push({
        page: page.name,
        kind: "form",
        host,
        web3forms: config.web3forms,
        configured: config.configured,
        note: !config.configured
          ? "Not connected — this form cannot deliver enquiries yet."
          : config.web3forms
            ? "Delivers to your email via Web3Forms. Studio cannot read Web3Forms submissions back — they live in your email inbox."
            : `Posts to ${host}. If that backend can list enquiries as JSON, connect it below to read them here.`,
      });
    }
    walkBody(ast.page?.body?.children ?? [], (node) => {
      if (node.kind !== "DataForm") return;
      found.push({
        page: page.name,
        kind: "dataform",
        host: null,
        web3forms: false,
        configured: true,
        table: node.table,
        note: `Writes to the "${node.table}" DATA table in your own backend. Read that table through your backend to see enquiries here.`,
      });
    });
  }
  return found;
}

/* ---------------- Reading the owner's backend ---------------- */

export type EnquiryFetch = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Fetch enquiries from the owner's backend endpoint (GET, JSON
 * array or { enquiries: [...] }). Only https (or localhost) is
 * accepted, matching the form-endpoint rule; failures throw a
 * plain message and return nothing — never invented rows.
 */
export async function fetchEnquiries(
  endpoint: string,
  fetchFn: EnquiryFetch,
): Promise<FormEnquiry[]> {
  let url: URL;
  try {
    url = new URL(endpoint.trim());
  } catch {
    throw new Error("Enter the full https address of your enquiry endpoint.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new Error("The enquiry endpoint must be https (http is allowed only for localhost).");
  }
  let response;
  try {
    response = await fetchFn(url.toString(), {
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new Error(`Could not reach ${url.host} — check the address and that your backend allows Studio to read it.`);
  }
  if (!response.ok) {
    throw new Error(`Your backend answered ${response.status} — enquiries were not loaded.`);
  }
  const body: unknown = await response.json().catch(() => null);
  const rows = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { enquiries?: unknown }).enquiries)
      ? ((body as { enquiries: unknown[] }).enquiries)
      : null;
  if (rows === null) {
    throw new Error("Your backend did not return a JSON list of enquiries.");
  }
  return rows.map((row) => normaliseEnquiry(row, "backend"));
}
