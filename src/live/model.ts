/**
 * Live-Data Mode (spec 3.12) — the pure, testable core of
 * Kelik's live content bindings.
 *
 * A DATA collection declared `DATA "prices" LIVE` (or bound with
 * `BIND "prices" LIVE`) is live-bound content: the compiled page
 * bakes a build-time snapshot of the rows into the HTML (SEO,
 * no-JS and first paint all see real content), and a tiny
 * runtime — emitted only when live bindings exist — fetches the
 * collection from its backend, validates every row against the
 * typed FIELD schema, and swaps values in place. Editing a price
 * in the admin therefore updates the live site with no rebuild,
 * while the page shell stays static.
 *
 * Freshness contract (honest, anti-cloaking): the snapshot and
 * the runtime render the SAME fields through the SAME template;
 * the runtime only ever substitutes fresher values for those
 * fields. The SEO mirror carries the snapshot text (the last
 * build's values); a rebuild refreshes it. The backend is
 * untrusted input: rows are schema-validated client-side, text
 * is assigned via textContent only, URL attributes are
 * allowlist-checked, and any invalid payload keeps the last
 * good snapshot on screen.
 *
 * This module resolves bindings from the AST, computes snapshot
 * rows and hashes, validates rows (mirroring
 * data/schema.ts validateRecordValues), normalises backend
 * payloads (Supabase REST arrays, GitHub TableFiles, and the
 * Kelik live envelope) and derives the proof claim. Semantic
 * analysis turns resolution problems into coded diagnostics
 * (KL3121–KL3130); both code generators consume the resolved
 * bindings; the write API (live/write.ts) shares the same
 * validation so server and client agree on what a row may hold.
 */

import { getProp, walkBody, type BindNode, type BodyNode, type DataNode, type PageNode, type ProgramNode } from "../ast.js";
import { validateRecordValues, type DataFieldSchema, type DataTableSchema } from "../data/schema.js";
import { sha256, stableStringify, type ProofLiveClaim } from "../proof.js";

export type { ProofLiveClaim };

/** One live-bindable field (the public projection of a FIELD). */
export interface LiveFieldSpec {
  name: string;
  /** Canonical type (ENUM folds to CHOICE, as in data/schema.ts). */
  type: string;
  required: boolean;
  choices?: string[];
}

/** One snapshot/live row: field name → display string value. */
export type LiveRow = Record<string, string>;

/** Project live configuration (kelik.json "live", spec 3.12). */
export interface LiveProjectConfig {
  backend: "supabase" | "github" | "mysql" | "postgres" | "local";
  /** GitHub "owner/repo" (defaults to each table's DATA repo). */
  repo?: string;
  /** GitHub branch the data files live on (default "main"). */
  branch?: string;
  /** Supabase project URL (defaults to kelik.json "supabase"). */
  url?: string;
  /** Supabase anon key (defaults to kelik.json "supabase"). */
  anonKey?: string;
  /**
   * Read-URL override: base URL serving `<table>.json` in the
   * Kelik live envelope. For self-hosted live APIs (and the
   * `kelik live serve` demo endpoint). https required, http
   * allowed only for localhost.
   */
  readUrl?: string;
}

/** A resolved BIND: everything codegen, proof and verify need. */
export interface LiveBinding {
  /** Stable per-page id: "bind-<table>" (+ "-2", "-3"… on repeats). */
  id: string;
  table: string;
  /** True when this binding refreshes at runtime. */
  live: boolean;
  backend: "github" | "supabase" | "mysql" | "postgres" | "local";
  /** Resolved read URL for live bindings; null when unresolvable. */
  readUrl: string | null;
  /** Supabase anon key for the read headers ("" otherwise). */
  anonKey: string;
  /** Public field specs (PRIVATE/ENCRYPTED/OWNER/PASSWORD excluded). */
  fields: LiveFieldSpec[];
  /** Field names the template references, in first-use order. */
  placeholders: string[];
  /** Build-time snapshot rows (RECORD seeds or build-fetched). */
  snapshot: LiveRow[];
  /** SHA-256 of the canonical snapshot (proof claim). */
  snapshotHash: string;
  /** Revalidation interval in seconds (0 = fetch once on load). */
  refreshSec: number;
  /** Text shown when the collection has no rows. */
  emptyText: string;
  /** The BIND node this binding came from. */
  node: BindNode;
}

/** REFRESH bounds (seconds): 0 = once, otherwise 15–3600. */
export const LIVE_REFRESH_MIN = 15;
export const LIVE_REFRESH_MAX = 3600;
export const LIVE_EMPTY_DEFAULT = "Nothing here yet — check back soon.";

/** Field types that may never appear in live (public) content. */
export function isLiveExposedField(field: DataFieldSchema): boolean {
  return !field.private && !field.encrypted && !field.owner && field.type !== "PASSWORD";
}

/** Public live field specs for a table schema. */
export function liveFieldSpecs(table: DataTableSchema): LiveFieldSpec[] {
  return table.fields.filter(isLiveExposedField).map((f) => ({
    name: f.name,
    type: f.type,
    required: f.required,
    ...(f.choices && f.choices.length > 0 ? { choices: [...f.choices] } : {}),
  }));
}

/** True when a DATA table is declared content-live (DATA … LIVE). */
export function tableIsLive(table: DataNode): boolean {
  if (table.live === true) return true;
  const prop = getProp(table.props, "LIVE");
  return prop !== undefined && (prop.value === true || String(prop.value).trim().toUpperCase() === "TRUE");
}

/** True when a BIND is live: its own LIVE flag, or its table's. */
export function bindingIsLive(node: BindNode, table: DataNode | undefined): boolean {
  if (node.live) return true;
  const prop = getProp(node.props, "LIVE");
  if (prop !== undefined) {
    return prop.value === true || String(prop.value).trim().toUpperCase() === "TRUE";
  }
  return table !== undefined && tableIsLive(table);
}

/* ------------------------------------------------------------------ */
/* Placeholders                                                        */
/* ------------------------------------------------------------------ */

const PLACEHOLDER_RE = /\{\{|\{([a-z][a-z0-9_-]*)\}/g;

/** Placeholder field names referenced by a template string, in order. */
export function extractPlaceholders(text: string): string[] {
  const names: string[] = [];
  for (const m of text.matchAll(PLACEHOLDER_RE)) {
    if (m[1] !== undefined && !names.includes(m[1])) names.push(m[1]);
  }
  return names;
}

/**
 * Substitute {field} placeholders with row values. `{{` is a
 * literal brace. Unknown fields substitute as "" (semantic
 * analysis rejects them at compile time; the runtime validates
 * rows before substituting, so this is only a belt-and-braces
 * fallback). The result is plain text — callers escape it for
 * HTML or assign it via textContent.
 */
export function substitutePlaceholders(text: string, row: LiveRow): string {
  return text.replace(PLACEHOLDER_RE, (whole, name: string | undefined) => {
    if (whole === "{{") return "{";
    return row[name as string] ?? "";
  });
}

/** Every placeholder referenced anywhere in a BIND template. */
export function templatePlaceholders(template: BodyNode[]): { name: string; node: BodyNode }[] {
  const found: { name: string; node: BodyNode }[] = [];
  const scan = (text: string, node: BodyNode): void => {
    for (const name of extractPlaceholders(text)) {
      if (!found.some((f) => f.name === name)) found.push({ name, node });
    }
  };
  const walk = (nodes: BodyNode[]): void => {
    for (const node of nodes) {
      if (node.kind === "Leaf") {
        scan(node.text, node);
        for (const seg of node.accents ?? []) scan(seg.text, node);
      } else if (LIVE_PROP_BLOCK_KINDS.has(node.kind)) {
        const pb = node as { text: string | null; props: { name: string; value: unknown }[] };
        if (pb.text !== null) scan(pb.text, node);
        for (const prop of pb.props) {
          if (typeof prop.value === "string" && LIVE_PLACEHOLDER_PROPS.has(prop.name)) scan(prop.value, node);
        }
      } else if (node.kind === "Container" || node.kind === "Use" || node.kind === "Plugin") {
        walk(node.children);
      }
    }
  };
  walk(template);
  return found;
}

/** Props whose values may carry {field} placeholders in a template. */
export const LIVE_PLACEHOLDER_PROPS: ReadonlySet<string> = new Set([
  "URL", "SOURCE", "SRC", "ALT", "CAPTION", "TEXT", "LABEL", "TITLE",
]);

/** Node kinds allowed inside a BIND template (spec 3.12). */
export const LIVE_TEMPLATE_KINDS: ReadonlySet<string> = new Set([
  "Leaf", "Container", "Image", "Link", "Button", "Use", "Effect",
]);

/** Prop-block kinds (IMAGE/LINK/BUTTON/…) as AST kind strings. */
export const LIVE_PROP_BLOCK_KINDS: ReadonlySet<string> = new Set([
  "Image", "Link", "Button", "Input", "Video", "Slide", "Audio",
]);

/* ------------------------------------------------------------------ */
/* Snapshot rows                                                       */
/* ------------------------------------------------------------------ */

/**
 * Snapshot rows for a table: build-fetched rows when supplied
 * (CLI `kelik build` refresh), otherwise the RECORD seeds.
 * Only live-exposed fields are carried; values are display
 * strings (BOOLs as "true"/"false", matching seedRecords).
 */
export function snapshotRowsFor(
  table: DataNode,
  schema: DataTableSchema,
  override?: LiveRow[],
): LiveRow[] {
  const exposed = new Set(liveFieldSpecs(schema).map((f) => f.name));
  const project = (values: Record<string, unknown>): LiveRow => {
    const row: LiveRow = {};
    for (const field of schema.fields) {
      if (!exposed.has(field.name)) continue;
      const raw = values[field.name];
      row[field.name] = raw === undefined || raw === null ? "" : String(raw);
    }
    return row;
  };
  if (override !== undefined) return override.map(project);
  return table.records.map((record) => {
    const values: Record<string, unknown> = {};
    for (const entry of record.values) {
      values[entry.name] = typeof entry.value === "boolean" ? String(entry.value) : entry.value;
    }
    return project(values);
  });
}

/** Canonical snapshot hash (proof claim + verify recomputation). */
export function snapshotHashOf(rows: LiveRow[]): string {
  return sha256(stableStringify(rows));
}

/* ------------------------------------------------------------------ */
/* Read-URL resolution                                                 */
/* ------------------------------------------------------------------ */

/**
 * https URL, or http on localhost (development/demo endpoints).
 * URLs carrying credentials (`https://user:pass@host/…`) are
 * refused: the read URL is embedded in the published page, so
 * userinfo in kelik.json would leak with it. Whitespace, control
 * characters and backslashes are refused too — browsers strip or
 * reinterpret them when resolving, so the fetched URL could
 * differ from the one that was validated.
 */
export function isLiveUrlAllowed(url: string): boolean {
  if (/[\s\\\u0000-\u001f\u007f]/.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.username !== "" || parsed.password !== "") return false;
    if (parsed.protocol === "https:") return parsed.hostname !== "";
    if (parsed.protocol === "http:") {
      return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]";
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * True when a value that would be embedded in the page as a
 * public/anon key is actually secret-shaped (Supabase sb_secret_
 * or service-role JWT, Stripe/GitHub secret shapes). kelik.json
 * is project input an agent may be handed; a secret pasted into
 * `live.anonKey` must never be compiled into the page or sent as
 * a Bearer token to the configured endpoint.
 */
export function isSecretShapedKey(value: string): boolean {
  if (/\bsb_secret_[A-Za-z0-9_-]{10,}\b/.test(value)) return true;
  if (/\b(?:sk_live|sk_test|rk_live|rk_test|whsec)_[A-Za-z0-9]{8,}\b/.test(value)) return true;
  if (/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}/.test(value)) return true;
  const jwt = /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/.exec(value);
  if (jwt) {
    try {
      const payload = (jwt[0].split(".")[1] as string).replace(/-/g, "+").replace(/_/g, "/");
      const json = decodeURIComponent(
        atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))
          .split("")
          .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`)
          .join(""),
      );
      if ((JSON.parse(json) as { role?: unknown }).role === "service_role") return true;
    } catch {
      /* undecodable JWT: not proven secret-shaped */
    }
  }
  return false;
}

/**
 * Resolve the anonymous read URL for a live table:
 *  - kelik.json live.readUrl override → <readUrl>/<table>.json
 *  - Supabase → <url>/rest/v1/<table>?select=*&order=created.asc
 *    (anon key travels in headers, never in the URL)
 *  - GitHub → raw.githubusercontent.com/<repo>/<branch>/data/<table>.json
 *  - MySQL/Postgres → <apiUrl>/live/<table> (generated API route)
 * Returns null when the backend connection is incomplete.
 */
export function resolveLiveReadUrl(
  table: DataTableSchema,
  config: LiveProjectConfig | null | undefined,
): string | null {
  if (config?.readUrl) {
    const base = config.readUrl.replace(/\/+$/, "");
    if (!isLiveUrlAllowed(base)) return null;
    // SQL backends serve <apiUrl>/live/<table> (spec 3.14: the
    // generated API's live route); other readUrl overrides serve
    // the <table>.json envelope shape.
    if (config.backend === "mysql" || config.backend === "postgres") return `${base}/${encodeURIComponent(table.name)}`;
    return `${base}/${encodeURIComponent(table.name)}.json`;
  }
  if (table.backend === "supabase") {
    const url = (config?.url ?? table.supabase?.url ?? "").replace(/\/+$/, "");
    if (!isLiveUrlAllowed(url)) return null;
    return `${url}/rest/v1/${encodeURIComponent(table.name)}?select=*&order=created.asc`;
  }
  if (table.backend === "mysql" || table.backend === "postgres") {
    const api = (table.sql?.apiUrl ?? "").replace(/\/+$/, "");
    if (!isLiveUrlAllowed(api)) return null;
    return `${api}/live/${encodeURIComponent(table.name)}`;
  }
  if (config?.backend === "mysql" || config?.backend === "postgres" || config?.backend === "local") {
    // Studio chose a SQL/local backend (spec 3.14) but no read
    // route is recorded yet — the deploy step writes readUrl.
    return null;
  }
  const repo = config?.repo ?? table.repo;
  // Reject "." / ".." segments: `../other` as owner or repo, or a
  // branch like `../../other/repo/main`, would let kelik.json
  // point the anonymous read at a different repository than the
  // one the page declares (browsers normalise dot segments).
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
  if (repo.split("/").some((seg) => seg === "." || seg === "..")) return null;
  const branch = config?.branch ?? "main";
  if (
    branch === "" ||
    /[\s\\\u0000-\u001f\u007f?#]/.test(branch) ||
    branch.split("/").some((seg) => seg === "" || seg === "." || seg === "..")
  ) {
    return null;
  }
  return `https://raw.githubusercontent.com/${repo}/${branch}/data/${encodeURIComponent(table.name)}.json`;
}

/**
 * Supabase anon key for read headers (config wins over table).
 * A secret-shaped value (sb_secret_, service-role JWT, …) is
 * refused — returned as "" so it is never embedded in the page
 * or sent to the endpoint; the read then fails closed.
 */
export function resolveLiveAnonKey(
  table: DataTableSchema,
  config: LiveProjectConfig | null | undefined,
): string {
  if (table.backend !== "supabase") return "";
  const key = config?.anonKey ?? table.supabase?.anonKey ?? "";
  return isSecretShapedKey(key) ? "" : key;
}

/* ------------------------------------------------------------------ */
/* Binding collection                                                  */
/* ------------------------------------------------------------------ */

function refreshSeconds(node: BindNode): number {
  const prop = getProp(node.props, "REFRESH");
  if (prop === undefined || typeof prop.value !== "string") return 0;
  const n = Number(prop.value.trim());
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/**
 * Resolve every BIND on the page into a LiveBinding. Tables are
 * matched against the extracted schemas; unknown tables resolve
 * with empty fields/snapshot (semantic analysis reports KL3121
 * and compilation stops before codegen).
 */
export function collectBindings(
  page: PageNode,
  schemas: DataTableSchema[],
  config?: LiveProjectConfig | null,
  snapshotOverrides?: Record<string, LiveRow[]>,
): LiveBinding[] {
  const schemaByName = new Map(schemas.map((s) => [s.name, s]));
  const nodeByName = new Map(page.data.map((t) => [t.name, t]));
  const binds: BindNode[] = [];
  if (page.body) {
    walkBody(page.body.children, (node) => {
      if (node.kind === "Bind") binds.push(node);
    });
  }
  const seen = new Map<string, number>();
  return binds.map((node) => {
    const schema = schemaByName.get(node.table);
    const tableNode = nodeByName.get(node.table);
    const live = bindingIsLive(node, tableNode);
    const count = (seen.get(node.table) ?? 0) + 1;
    seen.set(node.table, count);
    const id = count === 1 ? `bind-${node.table}` : `bind-${node.table}-${count}`;
    const snapshot =
      schema !== undefined && tableNode !== undefined
        ? snapshotRowsFor(tableNode, schema, snapshotOverrides?.[node.table])
        : [];
    const emptyProp = getProp(node.props, "EMPTY");
    return {
      id,
      table: node.table,
      live,
      backend: schema?.backend ?? "github",
      readUrl: live && schema !== undefined ? resolveLiveReadUrl(schema, config) : null,
      anonKey: schema !== undefined ? resolveLiveAnonKey(schema, config) : "",
      fields: schema !== undefined ? liveFieldSpecs(schema) : [],
      placeholders: templatePlaceholders(node.template).map((p) => p.name),
      snapshot,
      snapshotHash: snapshotHashOf(snapshot),
      refreshSec: refreshSeconds(node),
      emptyText:
        typeof emptyProp?.value === "string" && emptyProp.value.trim() !== ""
          ? emptyProp.value
          : LIVE_EMPTY_DEFAULT,
      node,
    };
  });
}

/** Proof claim for the page's bindings (absent when none). */
export function proofLiveClaim(bindings: LiveBinding[]): ProofLiveClaim | undefined {
  if (bindings.length === 0) return undefined;
  return {
    bindings: bindings.map((b) => ({
      id: b.id,
      table: b.table,
      live: b.live,
      backend: b.backend,
      rows: b.snapshot.length,
      snapshot: b.snapshotHash,
      fields: b.fields.map((f) => f.name),
    })),
    runtime: bindings.some((b) => b.live),
  };
}

/* ------------------------------------------------------------------ */
/* Payload normalisation + validation (shared by runtime & tools)      */
/* ------------------------------------------------------------------ */

/**
 * Normalise a backend payload into display rows:
 *  - Supabase REST: [{ id, created, <field>: value, … }, …]
 *  - GitHub TableFile: { records: [{ id, deleted?, fields: {…} }] }
 *  - Kelik live envelope: { table, version?, rows: [{…}] }
 * Returns null when the payload shape is unrecognisable.
 * Tombstones are dropped; non-exposed fields are stripped.
 */
export function parseLivePayload(payload: unknown, fields: LiveFieldSpec[]): LiveRow[] | null {
  const exposed = new Set(fields.map((f) => f.name));
  const project = (values: Record<string, unknown>): LiveRow => {
    const row: LiveRow = {};
    for (const field of fields) {
      const raw = values[field.name];
      row[field.name] = raw === undefined || raw === null ? "" : String(raw);
    }
    return row;
  };
  const fromRecords = (records: unknown[]): LiveRow[] | null => {
    const rows: LiveRow[] = [];
    for (const record of records) {
      if (typeof record !== "object" || record === null || Array.isArray(record)) return null;
      const rec = record as Record<string, unknown>;
      if (rec.deleted === true || rec._deleted === true) continue;
      const values =
        typeof rec.fields === "object" && rec.fields !== null && !Array.isArray(rec.fields)
          ? (rec.fields as Record<string, unknown>)
          : rec;
      rows.push(project(values));
    }
    return rows;
  };
  if (Array.isArray(payload)) return fromRecords(payload);
  if (typeof payload === "object" && payload !== null) {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.rows)) return fromRecords(obj.rows);
    if (Array.isArray(obj.records)) return fromRecords(obj.records);
  }
  return null;
}

/**
 * Validate live rows against the typed schema. Returns error
 * strings (empty = valid). Any error rejects the whole payload
 * at runtime — the page keeps its last good snapshot. Rules
 * mirror validateRecordValues (the write-side validator), plus
 * unknown-field rejection so a tampered backend cannot smuggle
 * extra keys into rendering.
 */
export function validateLiveRows(fields: LiveFieldSpec[], rows: LiveRow[]): string[] {
  const errors: string[] = [];
  const schema: DataTableSchema = {
    name: "live",
    repo: "",
    visibility: "public",
    submit: "direct",
    fields: fields.map((f) => ({
      name: f.name,
      type: f.type,
      private: false,
      required: f.required,
      ...(f.choices ? { choices: f.choices } : {}),
    })),
  };
  const known = new Set(fields.map((f) => f.name));
  // Row metadata keys ride along on stored rows (ids, tombstones,
  // revisions); they are never rendered, so they are not smuggling.
  const meta = new Set(["id", "created_at", "deleted", "_deleted", "_rev"]);
  rows.forEach((row, i) => {
    for (const key of Object.keys(row)) {
      if (!known.has(key) && !meta.has(key)) errors.push(`row ${i + 1}: unknown field "${key}"`);
    }
    for (const err of validateRecordValues(schema, row)) {
      errors.push(`row ${i + 1}: ${err}`);
    }
  });
  return errors;
}

/** Parse + validate a payload; null when it must be rejected. */
export function acceptLivePayload(payload: unknown, fields: LiveFieldSpec[]): LiveRow[] | null {
  const rows = parseLivePayload(payload, fields);
  if (rows === null) return null;
  return validateLiveRows(fields, rows).length === 0 ? rows : null;
}

/* ------------------------------------------------------------------ */
/* Embedded config (HTML target)                                       */
/* ------------------------------------------------------------------ */

export interface LiveConfigBinding {
  id: string;
  table: string;
  live: boolean;
  url: string | null;
  /** Supabase anon key (public by design; RLS is the boundary). */
  key?: string;
  fields: { n: string; ty: string; rq: boolean; ch?: string[] }[];
  /** Template row HTML with {{field}} tokens (compiler-generated). */
  tpl: string;
  /** Snapshot rows (the runtime's last-good seed). */
  snapshot: LiveRow[];
  refresh: number;
  empty: string;
}

export interface LiveConfig {
  v: 1;
  bindings: LiveConfigBinding[];
}

/** The embedded live-config script tag (deterministic, `<`-escaped). */
export function liveConfigScript(config: LiveConfig): string {
  const json = JSON.stringify(config).replace(/</g, "\\u003c");
  return `<script type="application/json" id="kelik-live-config">${json}</script>`;
}

/** Extract the live config from a compiled document (verify/QA). */
export function extractLiveConfig(doc: string): LiveConfig | null {
  const match = /<script type="application\/json" id="kelik-live-config">([\s\S]*?)<\/script>/.exec(doc);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1] as string) as LiveConfig;
    return parsed && parsed.v === 1 && Array.isArray(parsed.bindings) ? parsed : null;
  } catch {
    return null;
  }
}

/** All BIND nodes on a page (source order). */
export function pageBinds(page: PageNode): BindNode[] {
  const binds: BindNode[] = [];
  if (page.body) {
    walkBody(page.body.children, (node) => {
      if (node.kind === "Bind") binds.push(node);
    });
  }
  return binds;
}

/** True when the program uses any BIND (gates CSS/runtime/proof). */
export function programHasBinds(ast: ProgramNode): boolean {
  return ast.page !== null && pageBinds(ast.page).length > 0;
}

/**
 * Deep-clone BIND template nodes with {field} placeholders
 * substituted from one row (spec 3.12). Substitution touches
 * leaf text (and accent segments), prop-block inline text and
 * the placeholder props (URL/SOURCE/ALT/…). Values stay plain
 * text here — renderers escape them like any author text.
 * Shared by both code generators (HTML renders the clones;
 * canvas builds scene nodes from them).
 */
export function substituteTemplate(template: BodyNode[], row: LiveRow): BodyNode[] {
  const clones = structuredClone(template) as BodyNode[];
  const walk = (nodes: BodyNode[]): void => {
    for (const node of nodes) {
      if (node.kind === "Leaf") {
        node.text = substitutePlaceholders(node.text, row);
        for (const seg of node.accents ?? []) seg.text = substitutePlaceholders(seg.text, row);
      } else if (LIVE_PROP_BLOCK_KINDS.has(node.kind)) {
        const pb = node as unknown as { text: string | null; props: { name: string; value: unknown }[] };
        if (pb.text !== null) pb.text = substitutePlaceholders(pb.text, row);
        for (const prop of pb.props) {
          if (typeof prop.value === "string" && LIVE_PLACEHOLDER_PROPS.has(prop.name)) {
            prop.value = substitutePlaceholders(prop.value, row);
          }
        }
      } else if (node.kind === "Container" || node.kind === "Use" || node.kind === "Plugin") {
        walk(node.children);
      }
    }
  };
  walk(clones);
  return clones;
}
