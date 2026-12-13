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
import { type BindNode, type BodyNode, type DataNode, type PageNode, type ProgramNode } from "../ast.js";
import { type DataFieldSchema, type DataTableSchema } from "../data/schema.js";
import { type ProofLiveClaim } from "../proof.js";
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
export declare const LIVE_REFRESH_MIN = 15;
export declare const LIVE_REFRESH_MAX = 3600;
export declare const LIVE_EMPTY_DEFAULT = "Nothing here yet \u2014 check back soon.";
/** Field types that may never appear in live (public) content. */
export declare function isLiveExposedField(field: DataFieldSchema): boolean;
/** Public live field specs for a table schema. */
export declare function liveFieldSpecs(table: DataTableSchema): LiveFieldSpec[];
/** True when a DATA table is declared content-live (DATA … LIVE). */
export declare function tableIsLive(table: DataNode): boolean;
/** True when a BIND is live: its own LIVE flag, or its table's. */
export declare function bindingIsLive(node: BindNode, table: DataNode | undefined): boolean;
/** Placeholder field names referenced by a template string, in order. */
export declare function extractPlaceholders(text: string): string[];
/**
 * Substitute {field} placeholders with row values. `{{` is a
 * literal brace. Unknown fields substitute as "" (semantic
 * analysis rejects them at compile time; the runtime validates
 * rows before substituting, so this is only a belt-and-braces
 * fallback). The result is plain text — callers escape it for
 * HTML or assign it via textContent.
 */
export declare function substitutePlaceholders(text: string, row: LiveRow): string;
/** Every placeholder referenced anywhere in a BIND template. */
export declare function templatePlaceholders(template: BodyNode[]): {
    name: string;
    node: BodyNode;
}[];
/** Props whose values may carry {field} placeholders in a template. */
export declare const LIVE_PLACEHOLDER_PROPS: ReadonlySet<string>;
/** Node kinds allowed inside a BIND template (spec 3.12). */
export declare const LIVE_TEMPLATE_KINDS: ReadonlySet<string>;
/** Prop-block kinds (IMAGE/LINK/BUTTON/…) as AST kind strings. */
export declare const LIVE_PROP_BLOCK_KINDS: ReadonlySet<string>;
/**
 * Snapshot rows for a table: build-fetched rows when supplied
 * (CLI `kelik build` refresh), otherwise the RECORD seeds.
 * Only live-exposed fields are carried; values are display
 * strings (BOOLs as "true"/"false", matching seedRecords).
 */
export declare function snapshotRowsFor(table: DataNode, schema: DataTableSchema, override?: LiveRow[]): LiveRow[];
/** Canonical snapshot hash (proof claim + verify recomputation). */
export declare function snapshotHashOf(rows: LiveRow[]): string;
/**
 * https URL, or http on localhost (development/demo endpoints).
 * URLs carrying credentials (`https://user:pass@host/…`) are
 * refused: the read URL is embedded in the published page, so
 * userinfo in kelik.json would leak with it. Whitespace, control
 * characters and backslashes are refused too — browsers strip or
 * reinterpret them when resolving, so the fetched URL could
 * differ from the one that was validated.
 */
export declare function isLiveUrlAllowed(url: string): boolean;
/**
 * True when a value that would be embedded in the page as a
 * public/anon key is actually secret-shaped (Supabase sb_secret_
 * or service-role JWT, Stripe/GitHub secret shapes). kelik.json
 * is project input an agent may be handed; a secret pasted into
 * `live.anonKey` must never be compiled into the page or sent as
 * a Bearer token to the configured endpoint.
 */
export declare function isSecretShapedKey(value: string): boolean;
/**
 * Resolve the anonymous read URL for a live table:
 *  - kelik.json live.readUrl override → <readUrl>/<table>.json
 *  - Supabase → <url>/rest/v1/<table>?select=*&order=created.asc
 *    (anon key travels in headers, never in the URL)
 *  - GitHub → raw.githubusercontent.com/<repo>/<branch>/data/<table>.json
 *  - MySQL/Postgres → <apiUrl>/live/<table> (generated API route)
 * Returns null when the backend connection is incomplete.
 */
export declare function resolveLiveReadUrl(table: DataTableSchema, config: LiveProjectConfig | null | undefined): string | null;
/**
 * Supabase anon key for read headers (config wins over table).
 * A secret-shaped value (sb_secret_, service-role JWT, …) is
 * refused — returned as "" so it is never embedded in the page
 * or sent to the endpoint; the read then fails closed.
 */
export declare function resolveLiveAnonKey(table: DataTableSchema, config: LiveProjectConfig | null | undefined): string;
/**
 * Resolve every BIND on the page into a LiveBinding. Tables are
 * matched against the extracted schemas; unknown tables resolve
 * with empty fields/snapshot (semantic analysis reports KL3121
 * and compilation stops before codegen).
 */
export declare function collectBindings(page: PageNode, schemas: DataTableSchema[], config?: LiveProjectConfig | null, snapshotOverrides?: Record<string, LiveRow[]>): LiveBinding[];
/** Proof claim for the page's bindings (absent when none). */
export declare function proofLiveClaim(bindings: LiveBinding[]): ProofLiveClaim | undefined;
/**
 * Normalise a backend payload into display rows:
 *  - Supabase REST: [{ id, created, <field>: value, … }, …]
 *  - GitHub TableFile: { records: [{ id, deleted?, fields: {…} }] }
 *  - Kelik live envelope: { table, version?, rows: [{…}] }
 * Returns null when the payload shape is unrecognisable.
 * Tombstones are dropped; non-exposed fields are stripped.
 */
export declare function parseLivePayload(payload: unknown, fields: LiveFieldSpec[]): LiveRow[] | null;
/**
 * Validate live rows against the typed schema. Returns error
 * strings (empty = valid). Any error rejects the whole payload
 * at runtime — the page keeps its last good snapshot. Rules
 * mirror validateRecordValues (the write-side validator), plus
 * unknown-field rejection so a tampered backend cannot smuggle
 * extra keys into rendering.
 */
export declare function validateLiveRows(fields: LiveFieldSpec[], rows: LiveRow[]): string[];
/** Parse + validate a payload; null when it must be rejected. */
export declare function acceptLivePayload(payload: unknown, fields: LiveFieldSpec[]): LiveRow[] | null;
export interface LiveConfigBinding {
    id: string;
    table: string;
    live: boolean;
    url: string | null;
    /** Supabase anon key (public by design; RLS is the boundary). */
    key?: string;
    fields: {
        n: string;
        ty: string;
        rq: boolean;
        ch?: string[];
    }[];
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
export declare function liveConfigScript(config: LiveConfig): string;
/** Extract the live config from a compiled document (verify/QA). */
export declare function extractLiveConfig(doc: string): LiveConfig | null;
/** All BIND nodes on a page (source order). */
export declare function pageBinds(page: PageNode): BindNode[];
/** True when the program uses any BIND (gates CSS/runtime/proof). */
export declare function programHasBinds(ast: ProgramNode): boolean;
/**
 * Deep-clone BIND template nodes with {field} placeholders
 * substituted from one row (spec 3.12). Substitution touches
 * leaf text (and accent segments), prop-block inline text and
 * the placeholder props (URL/SOURCE/ALT/…). Values stay plain
 * text here — renderers escape them like any author text.
 * Shared by both code generators (HTML renders the clones;
 * canvas builds scene nodes from them).
 */
export declare function substituteTemplate(template: BodyNode[], row: LiveRow): BodyNode[];
