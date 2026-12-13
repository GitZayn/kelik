/**
 * Kelik Data (spec 3.3) — schema model shared by the compiler, the
 * generated runtime, the CLI and the tests.
 *
 * A DATA table is stored in its GitHub repository as two files:
 *   schema.json       — every table's fields (written by `kelik db`)
 *   data/<table>.json — the records
 *
 * PRIVATE field values are stored as ciphertext objects, never as
 * plaintext:
 *   { k: "aes-gcm", iv, ct }          — direct writes, password key
 *   { k: "sealed", epk, iv, ct }      — PR submissions, sealed to
 *                                       the owner's X25519 key
 * Everything else is plain JSON. The compiler enforces that
 * PRIVATE fields never target a public repository (KL3033) and
 * the runtime re-checks the repository's real visibility before
 * writing. The owner's seal public key is published in
 * schema.json as `sealKey` (base64 raw 32 bytes); the private key
 * lives only in the owner's local `.kelik-secrets.json` and is
 * never committed or compiled in. See SECURITY.md.
 */

import { getProp, walkBody, type ActionNode, type CallNode, type DataNode, type DataViewNode, type PageNode, type PayButtonNode } from "../ast.js";
import { sha256 } from "../proof.js";

export interface DataFieldSchema {
  name: string;
  type: string;
  private: boolean;
  required: boolean;
  /** ENCRYPTED (spec 3.7): client-side AES-GCM on top of backend access control. */
  encrypted?: boolean;
  /** CHOICE options (spec 3.7). */
  choices?: string[];
  /** RELATION target table (spec 3.8): FK to that table's id. */
  relation?: string;
  /** ONDELETE behaviour for a RELATION field (spec 3.8). Default RESTRICT. */
  onDelete?: "RESTRICT" | "CASCADE" | "SETNULL";
  /** OWNER (spec 3.8): holds auth.uid(); owner-row RLS applies. Supabase only. */
  owner?: boolean;
  /** PERUSER (spec 3.8): ENCRYPTED with a per-user derived key. */
  perUser?: boolean;
}

/** Who a PERMIT actor is (spec 3.8). */
export type PermitActor = "public" | "authenticated" | "owner-row" | (string & {});

/** Effective per-operation access matrix for a table (spec 3.8). */
export interface PermitMatrix {
  read: string[];
  write: string[];
  delete: string[];
}

export interface DataTableSchema {
  name: string;
  repo: string;
  visibility: "private" | "public";
  submit: "direct" | "pr" | "queue";
  fields: DataFieldSchema[];
  /** Storage backend (spec 3.7; mysql/postgres spec 3.8; local spec 3.13). Absent = "github" (pre-3.7 configs). */
  backend?: "github" | "supabase" | "mysql" | "postgres" | "local";
  /** Supabase project connection (spec 3.7). The anon key is public by design; RLS is the security boundary. */
  supabase?: { url: string; anonKey: string };
  /** Generated-API connection for mysql/postgres (spec 3.8). Only the public API base URL; DB credentials never reach the page. */
  sql?: { apiUrl: string };
  /** PUBLIC TRUE (spec 3.7, Supabase): anonymous reads allowed by RLS. PRIVATE fields forbid this (KL3058). */
  public?: boolean;
  /** LIVE (spec 3.7, Supabase): realtime updates enabled (any DATATABLE LIVE TRUE view). */
  live?: boolean;
  /** ROLES (spec 3.8): role names declared for this table's project. */
  roles?: string[];
  /** PERMIT matrix (spec 3.8): effective access per operation. */
  permits?: PermitMatrix;
  /**
   * Fields that get a Postgres index (spec 3.8): RELATION and
   * OWNER fields always; FILTER/SORT/SEARCH fields folded in from
   * the page's DATATABLE views.
   */
  indexFields?: string[];
  /**
   * Owner seal public key (base64 raw 32-byte X25519), when known.
   * The compiler cannot know it (it lives in the repository's
   * schema.json), so compiled configs omit it and the runtime
   * fetches schema.json at submission time; Node tooling and tests
   * may attach it directly. It is deliberately excluded from the
   * schema hash (see tableSchemaObject) so rotating the seal key
   * does not change the proof's schema claim.
   */
  sealKey?: string;
}

/** One stored record. PRIVATE values are ciphertext objects once sealed. */
export interface DataRecord {
  id: string;
  created: string;
  updated: string;
  /**
   * Monotonic per-record revision (security audit 3.3): every edit
   * increments it, and merge order is (rev, updated, content hash)
   * so a device with a skewed clock cannot win forever. Legacy
   * records without `rev` read as 0.
   */
  rev?: number;
  /**
   * Tombstone: a deleted record kept in the file so a concurrent
   * older edit cannot resurrect it. Tombstones carry no field
   * values. `kelik db compact` removes old tombstones.
   */
  deleted?: boolean;
  fields: Record<string, unknown>;
}

export interface TableFile {
  kelikData: 1;
  table: string;
  records: DataRecord[];
}

/**
 * PRIVATE value encrypted with the password-derived key (direct writes).
 * `v` absent = format v1 (PBKDF2-210k direct key, no AAD — legacy,
 * decrypt-only). `v: 2` = PBKDF2-600k → HKDF-separated field key,
 * AES-GCM with AAD binding repo/table/record/field and padded
 * plaintext (see crypto.ts). Unknown versions fail closed.
 */
export interface AesGcmValue {
  k: "aes-gcm";
  v?: 2;
  iv: string;
  ct: string;
}

/**
 * PRIVATE value sealed to the owner's X25519 public key (PR
 * submissions): `epk` is the ephemeral public key (base64 raw 32
 * bytes); the AES-GCM key comes from ECDH + HKDF-SHA256 (see
 * crypto.ts). Only the owner's seal private key can open it.
 * `v: 2` adds AAD binding + padded plaintext like AesGcmValue.
 */
export interface SealedValue {
  k: "sealed";
  v?: 2;
  epk: string;
  iv: string;
  ct: string;
}

/** Any protected PRIVATE value. Plaintext strings are never valid. */
export type EncryptedValue = AesGcmValue | SealedValue;

const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/** A 12-byte IV is exactly 16 base64 chars; a GCM ciphertext carries a 16-byte tag. */
function looksLikeIv(text: string): boolean {
  return text.length === 16 && B64_RE.test(text);
}
function looksLikeCiphertext(text: string): boolean {
  return text.length >= 24 && text.length % 4 === 0 && B64_RE.test(text);
}

export function isAesGcmValue(value: unknown): value is AesGcmValue {
  if (typeof value !== "object" || value === null) return false;
  const v = value as AesGcmValue;
  return (
    v.k === "aes-gcm" &&
    (v.v === undefined || v.v === 2) &&
    typeof v.iv === "string" &&
    typeof v.ct === "string" &&
    looksLikeIv(v.iv) &&
    looksLikeCiphertext(v.ct)
  );
}

export function isSealedValue(value: unknown): value is SealedValue {
  if (typeof value !== "object" || value === null) return false;
  const v = value as SealedValue;
  return (
    v.k === "sealed" &&
    (v.v === undefined || v.v === 2) &&
    typeof v.epk === "string" &&
    typeof v.iv === "string" &&
    typeof v.ct === "string" &&
    isValidSealKey(v.epk) &&
    looksLikeIv(v.iv) &&
    looksLikeCiphertext(v.ct)
  );
}

/**
 * True when a value claims to be protected (has a `k` marker) but
 * is not a well-formed ciphertext of a known version. Such values
 * must fail closed: they are never treated as plaintext to
 * re-encrypt, never displayed, and block writes to their record.
 */
export function isMalformedProtectedValue(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const k = (value as { k?: unknown }).k;
  if (k !== "aes-gcm" && k !== "sealed") return false;
  return !isEncryptedValue(value);
}

/** True for either protected form (password-encrypted or sealed). */
export function isEncryptedValue(value: unknown): value is EncryptedValue {
  return isAesGcmValue(value) || isSealedValue(value);
}

/** A seal key is base64 encoding exactly 32 raw X25519 bytes. */
export function isValidSealKey(text: unknown): text is string {
  if (typeof text !== "string") return false;
  const trimmed = text.trim();
  // 32 bytes → 44 base64 chars with one "=" of padding. Checked
  // arithmetically so this module needs no Buffer/atob.
  if (!/^[A-Za-z0-9+/]{43}=$/.test(trimmed)) return false;
  return true;
}

/**
 * The `role` claim of a JWT found in `value`, or null. Whitespace
 * anywhere in the token (line-wrapped pastes, spaces around the
 * dots) is stripped before matching, and the payload segment is
 * decoded as base64url whatever its first claim is — a detector
 * that only recognises `eyJ….eyJ…` with no gaps is trivially
 * evaded by wrapping the key across lines. This is a *detection*
 * helper for refusing secret keys in publishable places; it does
 * not verify the signature (only Supabase can).
 */
export function jwtRoleClaim(value: string): string | null {
  const compact = value.replace(/\s+/g, "");
  const match = /([A-Za-z0-9_-]{8,})\.([A-Za-z0-9_-]{8,})\.([A-Za-z0-9_-]{8,})/.exec(compact);
  if (!match) return null;
  try {
    const payload = (match[2] as string).replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let bits = 0;
    let acc = 0;
    const bytes: number[] = [];
    for (const ch of padded) {
      if (ch === "=") break;
      const v = alphabet.indexOf(ch);
      if (v < 0) return null;
      acc = (acc << 6) | v;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((acc >> bits) & 0xff);
      }
    }
    const parsed = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes))) as { role?: unknown };
    return typeof parsed.role === "string" ? parsed.role : null;
  } catch {
    return null;
  }
}

/**
 * True when `value` looks like a Supabase secret key: an
 * `sb_secret_…` key (whitespace-tolerant) or a JWT whose payload
 * role claim is `service_role`. Secret keys bypass row-level
 * security and must never reach a page, kelik.json or any other
 * publishable place; the anon/publishable key is the only key
 * Kelik compiles in.
 */
export function isSupabaseSecretKey(value: string): boolean {
  if (/sb_secret_[A-Za-z0-9_-]{8,}/.test(value.replace(/\s+/g, ""))) return true;
  return jwtRoleClaim(value) === "service_role";
}

/** The `sealKey` published in a schema.json text, or null. */
export function schemaSealKey(schemaText: string): string | null {
  try {
    const parsed = JSON.parse(schemaText) as { sealKey?: unknown };
    return isValidSealKey(parsed.sealKey) ? (parsed.sealKey as string).trim() : null;
  } catch {
    return null;
  }
}

/**
 * Static text of the generated data panels. These strings are the
 * ONLY data-related text in the proof/mirror token stream: dynamic
 * records are never claimed as static content. The HTML renderer,
 * the canvas mirror and the AST token walker all read them from
 * here so the three can never drift apart.
 */
export const DATA_STRINGS = {
  noteTable: "Records load live from GitHub. Private fields stay locked until you sign in.",
  noteFormDirect: "This form saves your entry to GitHub. Private fields are encrypted before they are stored.",
  noteFormPr: "Submissions are reviewed by the owner before they appear.",
  noteTableSb: "Records load live from the database. Private fields are visible only to signed-in staff.",
  noteFormDirectSb: "This form saves your entry to the database.",
  noteStats: "Live totals from your records. Private values stay locked until you sign in.",
  noteStatsSb: "Live totals from the database.",
  loadingStats: "Loading totals…",
  noteFormQueue: "Submissions are reviewed by the owner before they appear.",
  loading: "Loading records…",
  submitDefault: "Submit",
  addRecord: "Add record",
  locked: "Locked",
  offline: "Offline — showing last synced records.",
  signInToView: "Sign in to view these records.",
  noRecords: "No records yet.",
  choose: "Choose…",
  searchPlaceholder: "Search…",
  previous: "Previous",
  next: "Next",
  pageOf: "Page {page} of {pages}",
} as const;

/** Column header for a JOIN pair "customers.name" → "Customer name". */
export function joinHeaderLabel(pair: string): string {
  const dot = pair.indexOf(".");
  if (dot <= 0) return labelFor(pair);
  const table = pair.slice(0, dot);
  const field = pair.slice(dot + 1);
  const tableLabel = labelFor(table.replace(/s$/, ""));
  return `${tableLabel} ${field.toLowerCase()}`;
}

/** "first_name" → "First name"; "phone" → "Phone". */
export function labelFor(fieldName: string): string {
  const spaced = fieldName.replace(/[_-]+/g, " ").trim();
  return spaced === "" ? fieldName : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Default DATATABLE/DATAFORM heading when no TITLE prop is given. */
export function defaultTitle(tableName: string): string {
  return labelFor(tableName);
}

export function dataViewTitle(view: DataViewNode): string {
  const title = getProp(view.props, "TITLE");
  return title !== undefined && typeof title.value === "string" && title.value.trim() !== ""
    ? title.value
    : defaultTitle(view.table);
}

/** Effective SUBMIT mode: view prop, else table prop, else "direct". */
export function effectiveSubmitMode(view: DataViewNode, table: DataTableSchema | undefined): "direct" | "pr" | "queue" {
  const own = getProp(view.props, "SUBMIT");
  if (own !== undefined && typeof own.value === "string") {
    const mode = own.value.trim().toLowerCase();
    return mode === "pr" ? "pr" : mode === "queue" ? "queue" : "direct";
  }
  return table?.submit ?? "direct";
}

export function dataViewEditable(view: DataViewNode): boolean {
  const prop = getProp(view.props, "EDITABLE");
  return (
    prop?.value === true ||
    (typeof prop?.value === "string" && prop.value.trim().toUpperCase() === "TRUE")
  );
}

export function dataFormButton(view: DataViewNode): string {
  const button = getProp(view.props, "BUTTON");
  return button !== undefined && typeof button.value === "string" && button.value.trim() !== ""
    ? button.value
    : DATA_STRINGS.submitDefault;
}

/* ---------------- full-stack queries & permits (spec 3.8) ---------------- */

/** One JOIN display column: `JOIN "customers.name"`. */
export interface JoinSpec {
  table: string;
  field: string;
}

/** The server-side query a DATATABLE view asks for (spec 3.8). */
export interface DataViewQuery {
  joins: JoinSpec[];
  /** Page size (PAGE prop), null = load all rows. */
  page: number | null;
  /** SEARCH fields (ilike across these), [] = no search box. */
  search: string[];
  /** SORT "field asc|desc", null = created ascending. */
  sort: { field: string; dir: "asc" | "desc" } | null;
  /** FILTER "field=value", null = unfiltered. */
  filter: { field: string; value: string } | null;
}

function propText(view: DataViewNode, name: string): string | null {
  const prop = getProp(view.props, name);
  return prop !== undefined && typeof prop.value === "string" && prop.value.trim() !== ""
    ? prop.value.trim()
    : null;
}

/** Parse a DATATABLE's JOIN/PAGE/SEARCH/SORT/FILTER props. */
export function dataViewQuery(view: DataViewNode): DataViewQuery {
  const joins: JoinSpec[] = [];
  const joinRaw = propText(view, "JOIN");
  if (joinRaw !== null) {
    for (const part of joinRaw.split(",")) {
      const dot = part.trim().indexOf(".");
      if (dot > 0) joins.push({ table: part.trim().slice(0, dot), field: part.trim().slice(dot + 1) });
    }
  }
  const pageProp = getProp(view.props, "PAGE");
  const pageNum =
    pageProp === undefined ? NaN : typeof pageProp.value === "number" ? pageProp.value : Number(String(pageProp.value).trim());
  const page = Number.isInteger(pageNum) && pageNum > 0 ? pageNum : null;
  const searchRaw = propText(view, "SEARCH");
  const search =
    searchRaw === null ? [] : searchRaw.split(",").map((s) => s.trim()).filter((s) => s !== "");
  let sort: DataViewQuery["sort"] = null;
  const sortRaw = propText(view, "SORT");
  if (sortRaw !== null) {
    const parts = sortRaw.split(/\s+/);
    const field = parts[0] as string;
    const dir = (parts[1] ?? "asc").toLowerCase() === "desc" ? "desc" : "asc";
    if (field !== "") sort = { field, dir };
  }
  let filter: DataViewQuery["filter"] = null;
  const filterRaw = propText(view, "FILTER");
  if (filterRaw !== null) {
    const eq = filterRaw.indexOf("=");
    if (eq > 0) filter = { field: filterRaw.slice(0, eq).trim(), value: filterRaw.slice(eq + 1).trim() };
  }
  return { joins, page, search, sort, filter };
}

/** Default role set when a page declares no ROLES (spec 3.7 behaviour). */
export const DEFAULT_ROLES = ["owner", "staff", "kitchen"] as const;

/** Roles that see every row by default (the 3.7 staff set). */
export const STAFF_ROLES = ["owner", "staff", "kitchen"] as const;

/** Parse one PERMIT prop value: "READ staff,owner" → {op, actors}. */
export function parsePermit(value: string): { op: "read" | "write" | "delete"; actors: string[] } | null {
  const parts = value.trim().split(/\s+/);
  const opWord = (parts[0] ?? "").toUpperCase();
  const op = opWord === "READ" ? "read" : opWord === "WRITE" ? "write" : opWord === "DELETE" ? "delete" : null;
  if (op === null) return null;
  const actors = parts
    .slice(1)
    .join(" ")
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .filter((a) => a !== "");
  return { op, actors };
}

/**
 * The effective PERMIT matrix for a table: explicit PERMIT props
 * win per operation; otherwise the spec 3.7 defaults apply (public
 * read only for PUBLIC tables, staff read/write, owner delete),
 * with an OWNER field adding owner-row read/write so each user
 * sees and edits their own rows. Queue submissions are separate
 * (public insert as pending, generated alongside).
 */
export function effectivePermits(table: {
  public?: boolean;
  fields: DataFieldSchema[];
  permitProps?: { op: "read" | "write" | "delete"; actors: string[] }[];
}): PermitMatrix {
  const hasOwner = table.fields.some((f) => f.owner);
  const matrix: PermitMatrix = {
    read: table.public ? ["public"] : [...STAFF_ROLES],
    write: [...STAFF_ROLES],
    delete: ["owner"],
  };
  if (hasOwner) {
    if (!matrix.read.includes("owner-row")) matrix.read.push("owner-row");
    if (!matrix.write.includes("owner-row")) matrix.write.push("owner-row");
  }
  for (const permit of table.permitProps ?? []) {
    matrix[permit.op] = [...permit.actors];
  }
  return matrix;
}

/** The OWNER field of a table, when declared. */
export function ownerFieldOf(table: DataTableSchema): DataFieldSchema | undefined {
  return table.fields.find((f) => f.owner);
}

/** RELATION fields of a table. */
export function relationFieldsOf(table: DataTableSchema): DataFieldSchema[] {
  return table.fields.filter((f) => f.relation !== undefined);
}

/** Display label for a record of a relation target (picker + joins). */
export function relationLabelField(table: DataTableSchema): string {
  const named = table.fields.find((f) => f.name === "name" && !f.private);
  if (named) return named.name;
  const firstText = table.fields.find((f) => !f.private && !f.owner && f.type !== "RELATION");
  return firstText?.name ?? "id";
}

/**
 * The static visible-text tokens of a data view, in render order:
 * heading, note, field labels, then the submit button (form) or the
 * loading line (table). Renderers emit exactly this text; token
 * walkers push exactly this list.
 */
/** The explanatory note under a data view's heading (backend-aware). */
export function dataViewNote(view: DataViewNode, table: DataTableSchema | undefined): string {
  const serverDb = table?.backend === "supabase" || table?.backend === "mysql" || table?.backend === "postgres";
  if (view.kind === "DataStats") return serverDb ? DATA_STRINGS.noteStatsSb : DATA_STRINGS.noteStats;
  if (view.kind === "DataTable") return serverDb ? DATA_STRINGS.noteTableSb : DATA_STRINGS.noteTable;
  const mode = effectiveSubmitMode(view, table);
  if (mode === "pr") return DATA_STRINGS.noteFormPr;
  if (mode === "queue") return DATA_STRINGS.noteFormQueue;
  return serverDb ? DATA_STRINGS.noteFormDirectSb : DATA_STRINGS.noteFormDirect;
}

export function dataViewLabels(view: DataViewNode, table: DataTableSchema | undefined): string[] {
  const labels: string[] = [dataViewTitle(view)];
  labels.push(dataViewNote(view, table));
  if (view.kind === "DataStats") {
    // Stats labels: one per requested statistic, in render order.
    const truthy = (name: string): boolean => {
      const p = getProp(view.props, name);
      return p !== undefined && (p.value === true || (typeof p.value === "string" && p.value.trim().toUpperCase() === "TRUE"));
    };
    if (truthy("COUNT")) labels.push("Records");
    const sum = getProp(view.props, "SUM");
    if (sum !== undefined && typeof sum.value === "string") {
      for (const name of sum.value.split(",").map((s) => s.trim()).filter((s) => s !== "")) {
        labels.push(`Total ${labelFor(name).toLowerCase()}`);
      }
    }
    if (truthy("RECENT")) labels.push("Latest record");
    labels.push(DATA_STRINGS.loadingStats);
    return labels;
  }
  for (const field of table?.fields ?? []) {
    // OWNER fields are never form inputs (they fill from the
    // signed-in user), so forms do not label them.
    if (view.kind === "DataForm" && field.owner) continue;
    labels.push(labelFor(field.name));
    if (view.kind === "DataForm") {
      // Select options are visible text in the rendered form:
      // CHOICE options, and the relation picker's placeholder.
      if (field.type === "CHOICE" && field.choices) labels.push(...field.choices);
      if (field.relation !== undefined) labels.push(DATA_STRINGS.choose);
    }
  }
  if (view.kind === "DataTable") {
    // JOIN columns render as extra headers (spec 3.8).
    const join = getProp(view.props, "JOIN");
    if (join !== undefined && typeof join.value === "string") {
      for (const pair of join.value.split(",").map((s) => s.trim()).filter((s) => s !== "")) {
        labels.push(joinHeaderLabel(pair));
      }
    }
  }
  if (view.kind === "DataForm") labels.push(dataFormButton(view));
  else labels.push(DATA_STRINGS.loading);
  return labels;
}

/* ---------------- actions & payments (spec 3.7) ---------------- */

export interface ActionSchema {
  name: string;
  table: string;
  decrement: string;
  by: string;
  insert: string | null;
}

export interface PaymentSchema {
  provider: string;
  links: { amount: string; url: string }[];
  success: string | null;
}

export function extractActions(page: PageNode): ActionSchema[] {
  return page.actions.map((action: ActionNode) => ({
    name: action.name,
    table: String(getProp(action.props, "TABLE")?.value ?? ""),
    decrement: String(getProp(action.props, "DECREMENT")?.value ?? ""),
    by: String(getProp(action.props, "BY")?.value ?? "qty") || "qty",
    insert: (() => {
      const value = getProp(action.props, "INSERT")?.value;
      return typeof value === "string" && value !== "" ? value : null;
    })(),
  }));
}

export function extractPayments(page: PageNode): PaymentSchema[] {
  return page.payments.map((payment) => ({
    provider: payment.provider.trim().toLowerCase(),
    links: payment.links.map((l) => ({ amount: l.amount, url: l.url })),
    success: (() => {
      const value = getProp(payment.props, "SUCCESS")?.value;
      return typeof value === "string" && value !== "" ? value : null;
    })(),
  }));
}

/** CALL button label: inline text, else the action name capitalised. */
export function callLabel(node: CallNode): string {
  return node.label !== null && node.label.trim() !== "" ? node.label : labelFor(node.action);
}

/** PAYBUTTON label: inline text, else "Pay now". */
export function payLabel(node: PayButtonNode): string {
  return node.label !== null && node.label.trim() !== "" ? node.label : "Pay now";
}

/** DATATABLE ROWCALL button label. */
export function rowCallLabel(view: DataViewNode): string {
  const label = getProp(view.props, "ROWCALLLABEL");
  if (label !== undefined && typeof label.value === "string" && label.value.trim() !== "") return label.value;
  const call = getProp(view.props, "ROWCALL");
  return typeof call?.value === "string" ? labelFor(call.value) : "Run";
}

/** Extract the data schema from a page AST (declaration order). */
export function extractDataSchema(page: PageNode): DataTableSchema[] {
  // LIVE is declared on DATATABLE views; fold it onto the table so
  // SQL generation and the runtime agree on realtime tables.
  // FILTER/SORT/SEARCH fields fold in as index candidates (3.8).
  const liveTables = new Set<string>();
  const indexFieldsByTable = new Map<string, Set<string>>();
  if (page.body) {
    walkBody(page.body.children, (node) => {
      if (node.kind === "DataTable") {
        const live = getProp(node.props, "LIVE");
        if (live && (live.value === true || String(live.value).toLowerCase() === "true")) {
          liveTables.add(node.table);
        }
        const query = dataViewQuery(node);
        const set = indexFieldsByTable.get(node.table) ?? new Set<string>();
        if (query.filter && query.filter.field !== "status") set.add(query.filter.field);
        if (query.sort && query.sort.field !== "created") set.add(query.sort.field);
        for (const field of query.search) set.add(field);
        indexFieldsByTable.set(node.table, set);
      }
    });
  }
  return page.data.map((table: DataNode) => {
    const repoProp = getProp(table.props, "REPO");
    const submitProp = getProp(table.props, "SUBMIT");
    const sealKeyProp = getProp(table.props, "SEALKEY");
    const sealKeyPin =
      typeof sealKeyProp?.value === "string" && isValidSealKey(sealKeyProp.value)
        ? (sealKeyProp.value as string).trim()
        : undefined;
    const submitRaw =
      typeof submitProp?.value === "string" ? submitProp.value.trim().toLowerCase() : "";
    const publicProp = getProp(table.props, "PUBLIC");
    const anonProp = getProp(table.props, "ANONKEY");
    const isSupabase = table.backend === "supabase";
    const isSql = table.backend === "mysql" || table.backend === "postgres";
    const isLocal = table.backend === "local";
    const isPublic =
      publicProp !== undefined &&
      (publicProp.value === true || String(publicProp.value).toLowerCase() === "true");
    // ROLES / PERMIT (spec 3.8). PERMIT may repeat (one per op).
    const rolesProp = getProp(table.props, "ROLES");
    const roles =
      typeof rolesProp?.value === "string"
        ? rolesProp.value.split(",").map((r) => r.trim().toLowerCase()).filter((r) => r !== "")
        : undefined;
    const permitProps = table.props
      .filter((p) => p.name === "PERMIT" && typeof p.value === "string")
      .map((p) => parsePermit(p.value as string))
      .filter((p): p is NonNullable<typeof p> => p !== null);
    const fields = table.fields.map((f) => ({
      name: f.name,
      // Spec 3.10: ENUM is the typed-DATA spelling of CHOICE; the
      // stored/rendered type stays CHOICE so existing runtimes,
      // SQL generators and schema hashes see one canonical form.
      type: f.type.toUpperCase() === "ENUM" ? "CHOICE" : f.type.toUpperCase(),
      private: f.private,
      required: f.required,
      ...(f.encrypted ? { encrypted: true } : {}),
      ...(f.choices && f.choices.length > 0 ? { choices: [...f.choices] } : {}),
      ...(f.relation !== undefined ? { relation: f.relation } : {}),
      ...(f.relation !== undefined
        ? {
            onDelete: (["RESTRICT", "CASCADE", "SETNULL"].includes((f.onDelete ?? "").toUpperCase())
              ? (f.onDelete as string).toUpperCase()
              : "RESTRICT") as "RESTRICT" | "CASCADE" | "SETNULL",
          }
        : {}),
      ...(f.owner ? { owner: true } : {}),
      ...(f.perUser ? { perUser: true } : {}),
    }));
    const indexFields = new Set<string>(indexFieldsByTable.get(table.name) ?? []);
    for (const f of fields) {
      if (f.relation !== undefined || f.owner) indexFields.add(f.name);
    }
    return {
      name: table.name,
      repo: table.repo ?? "",
      visibility:
        typeof repoProp?.value === "string" && repoProp.value.trim().toLowerCase() === "public"
          ? "public"
          : "private",
      submit: submitRaw === "pr" ? "pr" : submitRaw === "queue" ? "queue" : "direct",
      ...(sealKeyPin !== undefined ? { sealKey: sealKeyPin } : {}),
      ...(isSupabase
        ? {
            backend: "supabase" as const,
            supabase: {
              url: (table.supabaseUrl ?? "").replace(/\/+$/, ""),
              anonKey: typeof anonProp?.value === "string" ? anonProp.value.trim() : "",
            },
            ...(isPublic ? { public: true } : {}),
            ...(liveTables.has(table.name) ? { live: true } : {}),
            ...(roles !== undefined && roles.length > 0 ? { roles } : {}),
            permits: effectivePermits({ public: isPublic, fields, permitProps }),
            ...(indexFields.size > 0 ? { indexFields: [...indexFields].sort() } : {}),
          }
        : isSql
          ? {
              backend: table.backend as "mysql" | "postgres",
              sql: { apiUrl: (table.apiUrl ?? "").replace(/\/+$/, "") },
              ...(isPublic ? { public: true } : {}),
              ...(roles !== undefined && roles.length > 0 ? { roles } : {}),
              permits: effectivePermits({ public: isPublic, fields, permitProps }),
              ...(indexFields.size > 0 ? { indexFields: [...indexFields].sort() } : {}),
            }
          : isLocal
            ? { backend: "local" as const }
            : {}),
      fields,
    };
  });
}

export function dataSchemaByName(tables: DataTableSchema[]): Map<string, DataTableSchema> {
  return new Map(tables.map((t) => [t.name, t]));
}

/** Stable JSON: object keys sorted recursively, arrays kept in order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * The schema object hashed into the proof record and written to
 * schema.json. The seal key is NOT part of it: it is published
 * beside the tables in schema.json, and rotating it must not
 * change the proof's schema claim.
 */
export function tableSchemaObject(table: DataTableSchema): Record<string, unknown> {
  const obj: Record<string, unknown> = {
    fields: table.fields.map((f) => ({
      name: f.name,
      type: f.type,
      private: f.private,
      required: f.required,
      ...(f.encrypted ? { encrypted: true } : {}),
      ...(f.choices && f.choices.length > 0 ? { choices: [...f.choices] } : {}),
      ...(f.relation !== undefined ? { relation: f.relation } : {}),
      ...(f.onDelete !== undefined ? { onDelete: f.onDelete } : {}),
      ...(f.owner ? { owner: true } : {}),
      ...(f.perUser ? { perUser: true } : {}),
    })),
    submit: table.submit,
    visibility: table.visibility,
  };
  // Spec 3.7: backend identity is part of the schema claim for
  // Supabase tables (GitHub tables keep their pre-3.7 hash). The
  // anon key is excluded — rotating it must not change the claim.
  if (table.backend === "supabase") {
    obj.backend = "supabase";
    obj.supabaseUrl = table.supabase?.url ?? "";
    if (table.public) obj.public = true;
    if (table.live) obj.live = true;
    // Spec 3.8: roles/permits join the claim only when they differ
    // from the 3.7 defaults, so unchanged tables keep their hash.
    // indexFields are a performance hint and stay out (like sealKey).
    if (table.roles !== undefined) obj.roles = [...table.roles];
    if (table.permits !== undefined) {
      const defaults = effectivePermits({ public: table.public, fields: table.fields });
      if (canonicalJson(table.permits) !== canonicalJson(defaults)) obj.permits = table.permits;
    }
  }
  // Spec 3.8: MySQL/PostgreSQL tables claim backend + API base
  // (the API URL is public configuration, like the Supabase URL).
  if (table.backend === "mysql" || table.backend === "postgres") {
    obj.backend = table.backend;
    obj.apiUrl = table.sql?.apiUrl ?? "";
    if (table.public) obj.public = true;
    if (table.roles !== undefined) obj.roles = [...table.roles];
    if (table.permits !== undefined) {
      const defaults = effectivePermits({ public: table.public, fields: table.fields });
      if (canonicalJson(table.permits) !== canonicalJson(defaults)) obj.permits = table.permits;
    }
  }
  return obj;
}

export function tableSchemaHash(table: DataTableSchema): string {
  return sha256(canonicalJson(tableSchemaObject(table)));
}

/** The proof-record data claim for a set of tables (spec 3.3). */
export function proofDataClaim(
  tables: DataTableSchema[],
  extras?: {
    actions?: ActionSchema[];
    payments?: PaymentSchema[];
    functions?: FunctionSchema[];
    triggers?: TriggerSchema[];
    schedules?: ScheduleSchema[];
    apis?: ApiSchema[];
  },
): {
  tables: { name: string; repo: string; schema: string; priv: number; submit: "direct" | "pr" | "queue"; backend?: "supabase" | "mysql" | "postgres" | "local" }[];
  actions?: string[];
  payments?: { links: string[] };
  functions?: string[];
  triggers?: string[];
  schedules?: string[];
  apis?: string[];
} {
  const claim: ReturnType<typeof proofDataClaim> = {
    tables: tables.map((t) => ({
      name: t.name,
      repo: t.repo,
      schema: tableSchemaHash(t),
      priv: t.fields.filter((f) => f.private).length,
      submit: t.submit,
      ...(t.backend === "supabase" || t.backend === "mysql" || t.backend === "postgres" || t.backend === "local"
        ? { backend: t.backend }
        : {}),
    })),
  };
  if (extras?.actions && extras.actions.length > 0) {
    claim.actions = extras.actions.map((a) => a.name).sort();
  }
  if (extras?.payments && extras.payments.length > 0) {
    claim.payments = {
      links: extras.payments.flatMap((p) => p.links.map((l) => l.url)).sort(),
    };
  }
  if (extras?.functions && extras.functions.length > 0) {
    claim.functions = extras.functions.map((f) => f.name).sort();
  }
  if (extras?.triggers && extras.triggers.length > 0) {
    claim.triggers = extras.triggers.map((t) => `${t.event} ${t.table} ${t.call}`).sort();
  }
  if (extras?.schedules && extras.schedules.length > 0) {
    claim.schedules = extras.schedules.map((s) => `${s.name} ${s.cron}`).sort();
  }
  if (extras?.apis && extras.apis.length > 0) {
    claim.apis = extras.apis.map((a) => `${a.table}:${a.access}`).sort();
  }
  return claim;
}

/* ---------------- functions, triggers, schedules, APIs (spec 3.8) ---------------- */

export interface FunctionSchema {
  name: string;
  table: string;
  auth: "required" | "none";
}

export interface TriggerSchema {
  event: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  call: string;
}

export interface ScheduleSchema {
  name: string;
  cron: string;
  call: string;
}

export interface ApiSchema {
  table: string;
  access: "public" | "authenticated";
}

export function extractFunctions(page: PageNode): FunctionSchema[] {
  return page.functions.map((fn) => ({
    name: fn.name,
    table: String(getProp(fn.props, "TABLE")?.value ?? ""),
    auth:
      String(getProp(fn.props, "AUTH")?.value ?? "required").trim().toLowerCase() === "none"
        ? ("none" as const)
        : ("required" as const),
  }));
}

export function extractTriggers(page: PageNode): TriggerSchema[] {
  return page.triggers.map((t) => ({ event: t.event, table: t.table, call: t.call }));
}

export function extractSchedules(page: PageNode): ScheduleSchema[] {
  return page.schedules.map((s) => ({
    name: s.name,
    cron: String(getProp(s.props, "CRON")?.value ?? ""),
    call: String(getProp(s.props, "CALL")?.value ?? s.name) || s.name,
  }));
}

export function extractApis(page: PageNode): ApiSchema[] {
  return page.apis.map((a) => ({ table: a.table, access: a.access }));
}

/**
 * schema.json content for a set of tables (deterministic). When a
 * seal key is given it is published as the top-level `sealKey`
 * (the owner's X25519 public key, base64 raw 32 bytes) so PR-mode
 * submitters can seal PRIVATE fields to it. An optional password
 * `verifier` (an AES-GCM encryption of a known constant, see
 * crypto.ts) lets sign-in prove the password is correct before any
 * write; it is an offline-guessing oracle only to readers of the
 * (private) repository, who already hold ciphertexts.
 */
export function schemaFileJson(
  tables: DataTableSchema[],
  sealKey?: string | null,
  verifier?: AesGcmValue | null,
): string {
  const sorted = [...tables].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const obj: Record<string, unknown> = { kelikData: 1, tables: {} };
  if (isValidSealKey(sealKey)) obj.sealKey = (sealKey as string).trim();
  if (verifier && isAesGcmValue(verifier)) obj.verifier = verifier;
  const tablesObj = obj.tables as Record<string, unknown>;
  for (const table of sorted) tablesObj[table.name] = tableSchemaObject(table);
  return `${JSON.stringify(obj, null, 2)}\n`;
}

/** The password verifier published in a schema.json text, or null. */
export function schemaVerifier(schemaText: string): AesGcmValue | null {
  try {
    const parsed = JSON.parse(schemaText) as { verifier?: unknown };
    return isAesGcmValue(parsed.verifier) ? parsed.verifier : null;
  } catch {
    return null;
  }
}

export function emptyTableFile(table: DataTableSchema): TableFile {
  return { kelikData: 1, table: table.name, records: [] };
}

export function tableFileJson(file: TableFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/* ---------------- hardened record parsing (audit 3.3) ---------------- */

/** Record ids become branch names and map keys: keep them inert. */
export const RECORD_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** Table files are small-business data; refuse absurd payloads. */
export const MAX_TABLE_BYTES = 4_000_000;
export const MAX_RECORDS_PER_TABLE = 5000;
export const MAX_FIELD_CHARS = 10_000;

export class DataParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataParseError";
  }
}

export interface ParsedTableFile {
  file: TableFile;
  /** Records dropped as invalid (bad id, malformed PRIVATE value, …). */
  dropped: number;
  /** Non-fatal problems worth surfacing (unknown keys removed, …). */
  warnings: string[];
}

const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Sanitize one raw record from repository JSON (attacker-controlled
 * in the PR flow). Returns null when the record must be dropped:
 * bad id, non-object fields, a malformed protected value in a
 * PRIVATE field, or a non-scalar value in any field. When the table
 * schema is known, unknown field keys are removed (this also kills
 * `__proto__`-style keys before they reach any object merge).
 */
export function sanitizeRecord(raw: unknown, table?: DataTableSchema): DataRecord | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !RECORD_ID_RE.test(r.id)) return null;
  if (typeof r.fields !== "object" || r.fields === null || Array.isArray(r.fields)) return null;
  const known = table ? new Map(table.fields.map((f) => [f.name, f])) : null;
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(r.fields as Record<string, unknown>)) {
    if (RESERVED_KEYS.has(key)) continue;
    const field = known?.get(key);
    if (known && field === undefined) continue;
    if (value === null || value === undefined) {
      fields[key] = "";
      continue;
    }
    if (typeof value === "string") {
      fields[key] = value.slice(0, MAX_FIELD_CHARS);
      continue;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      fields[key] = String(value);
      continue;
    }
    if (isEncryptedValue(value)) {
      // Ciphertext is only meaningful in PRIVATE fields; in a plain
      // field it is corruption — drop the record rather than guess.
      if (field && !field.private) return null;
      fields[key] = value;
      continue;
    }
    // Objects/arrays that are not well-formed ciphertext (including
    // malformed protected values) are never coerced or re-encrypted.
    return null;
  }
  const rev =
    typeof r.rev === "number" && Number.isFinite(r.rev) && r.rev >= 0
      ? Math.min(Math.floor(r.rev), Number.MAX_SAFE_INTEGER)
      : 0;
  const record: DataRecord = {
    id: r.id,
    created: typeof r.created === "string" ? r.created.slice(0, 40) : "",
    updated: typeof r.updated === "string" ? r.updated.slice(0, 40) : "",
    rev,
    fields: r.deleted === true ? {} : fields,
  };
  if (r.deleted === true) record.deleted = true;
  return record;
}

/**
 * Parse a data/<table>.json file, failing closed: malformed JSON,
 * an oversized file, or a wrong format version throws
 * DataParseError instead of silently reading as an empty table
 * (which the next write would then overwrite). Invalid records are
 * dropped and counted, never coerced.
 */
export function parseTableFileDetailed(
  text: string,
  tableName: string,
  table?: DataTableSchema,
): ParsedTableFile {
  if (text.length > MAX_TABLE_BYTES) {
    throw new DataParseError(
      `data/${tableName}.json is ${text.length} bytes (limit ${MAX_TABLE_BYTES}); refusing to load it`,
    );
  }
  let parsed: Partial<TableFile>;
  try {
    parsed = JSON.parse(text) as Partial<TableFile>;
  } catch {
    throw new DataParseError(`data/${tableName}.json is not valid JSON; refusing to treat it as empty`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new DataParseError(`data/${tableName}.json is not a Kelik table file`);
  }
  if (parsed.kelikData !== undefined && parsed.kelikData !== 1) {
    throw new DataParseError(`data/${tableName}.json has unsupported format version ${String(parsed.kelikData)}`);
  }
  const warnings: string[] = [];
  if (typeof parsed.table === "string" && parsed.table !== tableName) {
    warnings.push(`file declares table "${parsed.table}" but was loaded as "${tableName}"`);
  }
  const rawRecords = Array.isArray(parsed.records) ? parsed.records : [];
  if (rawRecords.length > MAX_RECORDS_PER_TABLE) {
    throw new DataParseError(
      `data/${tableName}.json holds ${rawRecords.length} records (limit ${MAX_RECORDS_PER_TABLE})`,
    );
  }
  const records: DataRecord[] = [];
  let dropped = 0;
  const seen = new Set<string>();
  for (const raw of rawRecords) {
    const record = sanitizeRecord(raw, table);
    if (record === null) {
      dropped += 1;
      continue;
    }
    if (seen.has(record.id)) {
      // Duplicate ids inside one file: keep the merge winner.
      const at = records.findIndex((r) => r.id === record.id);
      records[at] = compareRecords(records[at] as DataRecord, record) >= 0 ? (records[at] as DataRecord) : record;
      warnings.push(`duplicate record id "${record.id}" merged`);
      continue;
    }
    seen.add(record.id);
    records.push(record);
  }
  if (dropped > 0) warnings.push(`${dropped} invalid record(s) ignored`);
  return { file: { kelikData: 1, table: tableName, records }, dropped, warnings };
}

/**
 * Parse a data/<table>.json file. Throws DataParseError on malformed
 * content (fail closed — see parseTableFileDetailed).
 */
export function parseTableFile(text: string, tableName: string, table?: DataTableSchema): TableFile {
  return parseTableFileDetailed(text, tableName, table).file;
}

/** FNV-1a 32-bit over the canonical record — a deterministic tiebreak, mirrored in the runtime. */
export function recordContentHash(record: DataRecord): string {
  const canonical = canonicalJson({
    created: record.created,
    deleted: record.deleted === true,
    fields: record.fields,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Merge order for two versions of one record: higher `rev` wins,
 * then later `updated`, then the larger content hash — so every
 * client converges on the same winner regardless of clock skew or
 * arrival order. Returns >0 when `a` wins.
 */
export function compareRecords(a: DataRecord, b: DataRecord): number {
  const revA = a.rev ?? 0;
  const revB = b.rev ?? 0;
  if (revA !== revB) return revA - revB;
  if (a.updated !== b.updated) return a.updated < b.updated ? -1 : 1;
  const hashA = recordContentHash(a);
  const hashB = recordContentHash(b);
  return hashA === hashB ? 0 : hashA < hashB ? -1 : 1;
}

export interface MergeConflict {
  id: string;
  /** The version kept. */
  kept: DataRecord;
  /** The version that lost (same rev, different content). */
  dropped: DataRecord;
}

export interface MergeResult {
  records: DataRecord[];
  conflicts: MergeConflict[];
}

/**
 * Merge two record lists by id. A conflict is two versions with the
 * same `rev` but different content (both edited the same base): the
 * deterministic winner is kept and the loser is reported so callers
 * can tell the user instead of silently discarding an edit.
 * Tombstones participate like any record (higher rev wins).
 */
export function mergeRecordsDetailed(a: DataRecord[], b: DataRecord[]): MergeResult {
  const byId = new Map<string, DataRecord>();
  const conflicts: MergeConflict[] = [];
  for (const record of [...a, ...b]) {
    const existing = byId.get(record.id);
    if (existing === undefined) {
      byId.set(record.id, record);
      continue;
    }
    const cmp = compareRecords(existing, record);
    if (cmp === 0) continue;
    const kept = cmp > 0 ? existing : record;
    const dropped = cmp > 0 ? record : existing;
    if ((kept.rev ?? 0) === (dropped.rev ?? 0) && recordContentHash(kept) !== recordContentHash(dropped)) {
      conflicts.push({ id: record.id, kept, dropped });
    }
    byId.set(record.id, kept);
  }
  const records = [...byId.values()].sort((x, y) =>
    x.created !== y.created ? (x.created < y.created ? -1 : 1) : x.id < y.id ? -1 : x.id > y.id ? 1 : 0,
  );
  return { records, conflicts };
}

/**
 * Merge two record lists by id (see mergeRecordsDetailed). Result is
 * sorted by (created, id) so merged output is deterministic.
 */
export function mergeRecords(a: DataRecord[], b: DataRecord[]): DataRecord[] {
  return mergeRecordsDetailed(a, b).records;
}

/** The next revision of a record after an edit. */
export function nextRev(record: DataRecord | undefined): number {
  return (record?.rev ?? 0) + 1;
}

/** A tombstone for `record`: deleted, values cleared, rev bumped. */
export function tombstoneRecord(record: DataRecord, now: string): DataRecord {
  return {
    id: record.id,
    created: record.created,
    updated: now,
    rev: nextRev(record),
    deleted: true,
    fields: {},
  };
}

/** Records a user should see (tombstones hidden). */
export function visibleRecords(records: DataRecord[]): DataRecord[] {
  return records.filter((r) => r.deleted !== true);
}

/**
 * Light record validation shared by CLI/tests (the browser runtime
 * carries the same rules inline): required fields present, EMAIL
 * looks like an email, NUMBER parses, DATE is YYYY-MM-DD.
 * Protected PRIVATE values (either ciphertext form) satisfy
 * `required` and skip format checks — ciphertext cannot be
 * format-checked, and rejecting it would refuse valid sealed
 * submissions.
 */
export function validateRecordValues(
  table: DataTableSchema,
  values: Record<string, unknown>,
): string[] {
  const errors: string[] = [];
  for (const field of table.fields) {
    if (field.owner) continue; // set from the signed-in user, never typed
    const raw = values[field.name];
    if (isMalformedProtectedValue(raw)) {
      errors.push(`${labelFor(field.name)} holds a damaged encrypted value`);
      continue;
    }
    if (isEncryptedValue(raw)) continue;
    const text = raw === undefined || raw === null ? "" : String(raw).trim();
    if (field.required && text === "") {
      errors.push(`${labelFor(field.name)} is required`);
      continue;
    }
    if (text === "") continue;
    if (field.type === "EMAIL" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      errors.push(`${labelFor(field.name)} must be an email address`);
    }
    if (field.type === "NUMBER" && !/^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/.test(text)) {
      errors.push(`${labelFor(field.name)} must be a number`);
    }
    if (field.type === "DATE") {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
      const real =
        m !== null &&
        (() => {
          const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
          return (
            d.getUTCFullYear() === Number(m[1]) &&
            d.getUTCMonth() === Number(m[2]) - 1 &&
            d.getUTCDate() === Number(m[3])
          );
        })();
      if (!real) errors.push(`${labelFor(field.name)} must be a date (YYYY-MM-DD)`);
    }
    // Spec 3.10 typed fields, mirroring the compile-time RECORD
    // checks so runtime submissions obey the same schema.
    if (field.type === "TEL" && !/^\+?[0-9][0-9\s().-]{5,19}$/.test(text)) {
      errors.push(`${labelFor(field.name)} must be a phone number`);
    }
    if (field.type === "MONEY" && !/^[£$€]?\d+(\.\d{1,2})?$/.test(text)) {
      errors.push(`${labelFor(field.name)} must be an amount like 4.50`);
    }
    if (field.type === "BOOL" && !/^(true|false)$/i.test(text)) {
      errors.push(`${labelFor(field.name)} must be true or false`);
    }
    if (
      (field.type === "CHOICE" || field.type === "ENUM") &&
      field.choices !== undefined &&
      field.choices.length > 0 &&
      !field.choices.includes(text)
    ) {
      errors.push(`${labelFor(field.name)} must be one of: ${field.choices.join(", ")}`);
    }
    if (field.type === "URL" && !isRecordUrlValue(text)) {
      errors.push(`${labelFor(field.name)} must be a URL or path without spaces`);
    }
    if (field.type === "IMAGE" && !isRecordImageValue(text)) {
      errors.push(`${labelFor(field.name)} must be an image URL or path (.png, .jpg, .jpeg, .gif, .webp, .svg, .avif)`);
    }
  }
  return errors;
}

/** URL field value: http(s) URL with a host, or a spaceless relative/root path. */
function isRecordUrlValue(text: string): boolean {
  if (/\s/.test(text)) return false;
  if (/^https?:\/\//i.test(text)) {
    try {
      return new URL(text).hostname !== "";
    } catch {
      return false;
    }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return false;
  return text !== "";
}

/** IMAGE field value: a URL/path whose path part ends in an image extension. */
function isRecordImageValue(text: string): boolean {
  if (!isRecordUrlValue(text)) return false;
  const path = text.split(/[?#]/)[0] as string;
  return /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(path);
}

/**
 * Build the seed records declared with RECORD blocks (spec
 * 3.10). Compile-time validation has already checked every value
 * against the FIELD schema; seeding stores BOOLs as the runtime's
 * "true"/"false" strings and never touches OWNER/PRIVATE/
 * ENCRYPTED fields (the compiler rejects seeding those).
 * Deterministic ids (seed-1, seed-2, …) make re-running
 * `kelik db create` idempotent for a fresh table file.
 */
export function seedRecords(table: DataNode, now: string): DataRecord[] {
  return table.records.map((record, index) => {
    const fields: Record<string, unknown> = {};
    for (const entry of record.values) {
      fields[entry.name] = typeof entry.value === "boolean" ? String(entry.value) : entry.value;
    }
    return { id: `seed-${index + 1}`, created: now, updated: now, rev: 1, fields };
  });
}

/**
 * Records holding plaintext PRIVATE values. Sealed submissions do
 * NOT count: a sealed value is protected ciphertext awaiting the
 * owner's unseal step, not plaintext. New PR submissions are
 * always sealed, so a non-zero count means legacy data (or a
 * hand-edited file) that the next owner sign-in / `kelik db
 * unseal` will encrypt.
 */
export function countUnsealed(table: DataTableSchema, records: DataRecord[]): number {
  const privateNames = table.fields.filter((f) => f.private).map((f) => f.name);
  if (privateNames.length === 0) return 0;
  return visibleRecords(records).filter((r) =>
    privateNames.some((name) => {
      const v = r.fields[name];
      return v !== undefined && v !== "" && !isEncryptedValue(v);
    }),
  ).length;
}

/**
 * Records with sealed PRIVATE values awaiting the owner's unseal
 * step (owner sign-in with the seal key, or `kelik db unseal`),
 * which re-encrypts them under the password key.
 */
export function countSealedPending(table: DataTableSchema, records: DataRecord[]): number {
  const privateNames = table.fields.filter((f) => f.private).map((f) => f.name);
  if (privateNames.length === 0) return 0;
  return visibleRecords(records).filter((r) => privateNames.some((name) => isSealedValue(r.fields[name]))).length;
}

/** Names of PRIVATE fields holding non-empty plaintext in a record. */
export function plaintextPrivateFields(table: DataTableSchema, record: DataRecord): string[] {
  return table.fields
    .filter((f) => f.private)
    .map((f) => f.name)
    .filter((name) => {
      const v = record.fields[name];
      return v !== undefined && v !== "" && !isEncryptedValue(v);
    });
}
