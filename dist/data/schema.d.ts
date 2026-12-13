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
import { type CallNode, type DataNode, type DataViewNode, type PageNode, type PayButtonNode } from "../ast.js";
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
    supabase?: {
        url: string;
        anonKey: string;
    };
    /** Generated-API connection for mysql/postgres (spec 3.8). Only the public API base URL; DB credentials never reach the page. */
    sql?: {
        apiUrl: string;
    };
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
export declare function isAesGcmValue(value: unknown): value is AesGcmValue;
export declare function isSealedValue(value: unknown): value is SealedValue;
/**
 * True when a value claims to be protected (has a `k` marker) but
 * is not a well-formed ciphertext of a known version. Such values
 * must fail closed: they are never treated as plaintext to
 * re-encrypt, never displayed, and block writes to their record.
 */
export declare function isMalformedProtectedValue(value: unknown): boolean;
/** True for either protected form (password-encrypted or sealed). */
export declare function isEncryptedValue(value: unknown): value is EncryptedValue;
/** A seal key is base64 encoding exactly 32 raw X25519 bytes. */
export declare function isValidSealKey(text: unknown): text is string;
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
export declare function jwtRoleClaim(value: string): string | null;
/**
 * True when `value` looks like a Supabase secret key: an
 * `sb_secret_…` key (whitespace-tolerant) or a JWT whose payload
 * role claim is `service_role`. Secret keys bypass row-level
 * security and must never reach a page, kelik.json or any other
 * publishable place; the anon/publishable key is the only key
 * Kelik compiles in.
 */
export declare function isSupabaseSecretKey(value: string): boolean;
/** The `sealKey` published in a schema.json text, or null. */
export declare function schemaSealKey(schemaText: string): string | null;
/**
 * Static text of the generated data panels. These strings are the
 * ONLY data-related text in the proof/mirror token stream: dynamic
 * records are never claimed as static content. The HTML renderer,
 * the canvas mirror and the AST token walker all read them from
 * here so the three can never drift apart.
 */
export declare const DATA_STRINGS: {
    readonly noteTable: "Records load live from GitHub. Private fields stay locked until you sign in.";
    readonly noteFormDirect: "This form saves your entry to GitHub. Private fields are encrypted before they are stored.";
    readonly noteFormPr: "Submissions are reviewed by the owner before they appear.";
    readonly noteTableSb: "Records load live from the database. Private fields are visible only to signed-in staff.";
    readonly noteFormDirectSb: "This form saves your entry to the database.";
    readonly noteStats: "Live totals from your records. Private values stay locked until you sign in.";
    readonly noteStatsSb: "Live totals from the database.";
    readonly loadingStats: "Loading totals…";
    readonly noteFormQueue: "Submissions are reviewed by the owner before they appear.";
    readonly loading: "Loading records…";
    readonly submitDefault: "Submit";
    readonly addRecord: "Add record";
    readonly locked: "Locked";
    readonly offline: "Offline — showing last synced records.";
    readonly signInToView: "Sign in to view these records.";
    readonly noRecords: "No records yet.";
    readonly choose: "Choose…";
    readonly searchPlaceholder: "Search…";
    readonly previous: "Previous";
    readonly next: "Next";
    readonly pageOf: "Page {page} of {pages}";
};
/** Column header for a JOIN pair "customers.name" → "Customer name". */
export declare function joinHeaderLabel(pair: string): string;
/** "first_name" → "First name"; "phone" → "Phone". */
export declare function labelFor(fieldName: string): string;
/** Default DATATABLE/DATAFORM heading when no TITLE prop is given. */
export declare function defaultTitle(tableName: string): string;
export declare function dataViewTitle(view: DataViewNode): string;
/** Effective SUBMIT mode: view prop, else table prop, else "direct". */
export declare function effectiveSubmitMode(view: DataViewNode, table: DataTableSchema | undefined): "direct" | "pr" | "queue";
export declare function dataViewEditable(view: DataViewNode): boolean;
export declare function dataFormButton(view: DataViewNode): string;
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
    sort: {
        field: string;
        dir: "asc" | "desc";
    } | null;
    /** FILTER "field=value", null = unfiltered. */
    filter: {
        field: string;
        value: string;
    } | null;
}
/** Parse a DATATABLE's JOIN/PAGE/SEARCH/SORT/FILTER props. */
export declare function dataViewQuery(view: DataViewNode): DataViewQuery;
/** Default role set when a page declares no ROLES (spec 3.7 behaviour). */
export declare const DEFAULT_ROLES: readonly ["owner", "staff", "kitchen"];
/** Roles that see every row by default (the 3.7 staff set). */
export declare const STAFF_ROLES: readonly ["owner", "staff", "kitchen"];
/** Parse one PERMIT prop value: "READ staff,owner" → {op, actors}. */
export declare function parsePermit(value: string): {
    op: "read" | "write" | "delete";
    actors: string[];
} | null;
/**
 * The effective PERMIT matrix for a table: explicit PERMIT props
 * win per operation; otherwise the spec 3.7 defaults apply (public
 * read only for PUBLIC tables, staff read/write, owner delete),
 * with an OWNER field adding owner-row read/write so each user
 * sees and edits their own rows. Queue submissions are separate
 * (public insert as pending, generated alongside).
 */
export declare function effectivePermits(table: {
    public?: boolean;
    fields: DataFieldSchema[];
    permitProps?: {
        op: "read" | "write" | "delete";
        actors: string[];
    }[];
}): PermitMatrix;
/** The OWNER field of a table, when declared. */
export declare function ownerFieldOf(table: DataTableSchema): DataFieldSchema | undefined;
/** RELATION fields of a table. */
export declare function relationFieldsOf(table: DataTableSchema): DataFieldSchema[];
/** Display label for a record of a relation target (picker + joins). */
export declare function relationLabelField(table: DataTableSchema): string;
/**
 * The static visible-text tokens of a data view, in render order:
 * heading, note, field labels, then the submit button (form) or the
 * loading line (table). Renderers emit exactly this text; token
 * walkers push exactly this list.
 */
/** The explanatory note under a data view's heading (backend-aware). */
export declare function dataViewNote(view: DataViewNode, table: DataTableSchema | undefined): string;
export declare function dataViewLabels(view: DataViewNode, table: DataTableSchema | undefined): string[];
export interface ActionSchema {
    name: string;
    table: string;
    decrement: string;
    by: string;
    insert: string | null;
}
export interface PaymentSchema {
    provider: string;
    links: {
        amount: string;
        url: string;
    }[];
    success: string | null;
}
export declare function extractActions(page: PageNode): ActionSchema[];
export declare function extractPayments(page: PageNode): PaymentSchema[];
/** CALL button label: inline text, else the action name capitalised. */
export declare function callLabel(node: CallNode): string;
/** PAYBUTTON label: inline text, else "Pay now". */
export declare function payLabel(node: PayButtonNode): string;
/** DATATABLE ROWCALL button label. */
export declare function rowCallLabel(view: DataViewNode): string;
/** Extract the data schema from a page AST (declaration order). */
export declare function extractDataSchema(page: PageNode): DataTableSchema[];
export declare function dataSchemaByName(tables: DataTableSchema[]): Map<string, DataTableSchema>;
/** Stable JSON: object keys sorted recursively, arrays kept in order. */
export declare function canonicalJson(value: unknown): string;
/**
 * The schema object hashed into the proof record and written to
 * schema.json. The seal key is NOT part of it: it is published
 * beside the tables in schema.json, and rotating it must not
 * change the proof's schema claim.
 */
export declare function tableSchemaObject(table: DataTableSchema): Record<string, unknown>;
export declare function tableSchemaHash(table: DataTableSchema): string;
/** The proof-record data claim for a set of tables (spec 3.3). */
export declare function proofDataClaim(tables: DataTableSchema[], extras?: {
    actions?: ActionSchema[];
    payments?: PaymentSchema[];
    functions?: FunctionSchema[];
    triggers?: TriggerSchema[];
    schedules?: ScheduleSchema[];
    apis?: ApiSchema[];
}): {
    tables: {
        name: string;
        repo: string;
        schema: string;
        priv: number;
        submit: "direct" | "pr" | "queue";
        backend?: "supabase" | "mysql" | "postgres" | "local";
    }[];
    actions?: string[];
    payments?: {
        links: string[];
    };
    functions?: string[];
    triggers?: string[];
    schedules?: string[];
    apis?: string[];
};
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
export declare function extractFunctions(page: PageNode): FunctionSchema[];
export declare function extractTriggers(page: PageNode): TriggerSchema[];
export declare function extractSchedules(page: PageNode): ScheduleSchema[];
export declare function extractApis(page: PageNode): ApiSchema[];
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
export declare function schemaFileJson(tables: DataTableSchema[], sealKey?: string | null, verifier?: AesGcmValue | null): string;
/** The password verifier published in a schema.json text, or null. */
export declare function schemaVerifier(schemaText: string): AesGcmValue | null;
export declare function emptyTableFile(table: DataTableSchema): TableFile;
export declare function tableFileJson(file: TableFile): string;
/** Record ids become branch names and map keys: keep them inert. */
export declare const RECORD_ID_RE: RegExp;
/** Table files are small-business data; refuse absurd payloads. */
export declare const MAX_TABLE_BYTES = 4000000;
export declare const MAX_RECORDS_PER_TABLE = 5000;
export declare const MAX_FIELD_CHARS = 10000;
export declare class DataParseError extends Error {
    constructor(message: string);
}
export interface ParsedTableFile {
    file: TableFile;
    /** Records dropped as invalid (bad id, malformed PRIVATE value, …). */
    dropped: number;
    /** Non-fatal problems worth surfacing (unknown keys removed, …). */
    warnings: string[];
}
/**
 * Sanitize one raw record from repository JSON (attacker-controlled
 * in the PR flow). Returns null when the record must be dropped:
 * bad id, non-object fields, a malformed protected value in a
 * PRIVATE field, or a non-scalar value in any field. When the table
 * schema is known, unknown field keys are removed (this also kills
 * `__proto__`-style keys before they reach any object merge).
 */
export declare function sanitizeRecord(raw: unknown, table?: DataTableSchema): DataRecord | null;
/**
 * Parse a data/<table>.json file, failing closed: malformed JSON,
 * an oversized file, or a wrong format version throws
 * DataParseError instead of silently reading as an empty table
 * (which the next write would then overwrite). Invalid records are
 * dropped and counted, never coerced.
 */
export declare function parseTableFileDetailed(text: string, tableName: string, table?: DataTableSchema): ParsedTableFile;
/**
 * Parse a data/<table>.json file. Throws DataParseError on malformed
 * content (fail closed — see parseTableFileDetailed).
 */
export declare function parseTableFile(text: string, tableName: string, table?: DataTableSchema): TableFile;
/** FNV-1a 32-bit over the canonical record — a deterministic tiebreak, mirrored in the runtime. */
export declare function recordContentHash(record: DataRecord): string;
/**
 * Merge order for two versions of one record: higher `rev` wins,
 * then later `updated`, then the larger content hash — so every
 * client converges on the same winner regardless of clock skew or
 * arrival order. Returns >0 when `a` wins.
 */
export declare function compareRecords(a: DataRecord, b: DataRecord): number;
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
export declare function mergeRecordsDetailed(a: DataRecord[], b: DataRecord[]): MergeResult;
/**
 * Merge two record lists by id (see mergeRecordsDetailed). Result is
 * sorted by (created, id) so merged output is deterministic.
 */
export declare function mergeRecords(a: DataRecord[], b: DataRecord[]): DataRecord[];
/** The next revision of a record after an edit. */
export declare function nextRev(record: DataRecord | undefined): number;
/** A tombstone for `record`: deleted, values cleared, rev bumped. */
export declare function tombstoneRecord(record: DataRecord, now: string): DataRecord;
/** Records a user should see (tombstones hidden). */
export declare function visibleRecords(records: DataRecord[]): DataRecord[];
/**
 * Light record validation shared by CLI/tests (the browser runtime
 * carries the same rules inline): required fields present, EMAIL
 * looks like an email, NUMBER parses, DATE is YYYY-MM-DD.
 * Protected PRIVATE values (either ciphertext form) satisfy
 * `required` and skip format checks — ciphertext cannot be
 * format-checked, and rejecting it would refuse valid sealed
 * submissions.
 */
export declare function validateRecordValues(table: DataTableSchema, values: Record<string, unknown>): string[];
/**
 * Build the seed records declared with RECORD blocks (spec
 * 3.10). Compile-time validation has already checked every value
 * against the FIELD schema; seeding stores BOOLs as the runtime's
 * "true"/"false" strings and never touches OWNER/PRIVATE/
 * ENCRYPTED fields (the compiler rejects seeding those).
 * Deterministic ids (seed-1, seed-2, …) make re-running
 * `kelik db create` idempotent for a fresh table file.
 */
export declare function seedRecords(table: DataNode, now: string): DataRecord[];
/**
 * Records holding plaintext PRIVATE values. Sealed submissions do
 * NOT count: a sealed value is protected ciphertext awaiting the
 * owner's unseal step, not plaintext. New PR submissions are
 * always sealed, so a non-zero count means legacy data (or a
 * hand-edited file) that the next owner sign-in / `kelik db
 * unseal` will encrypt.
 */
export declare function countUnsealed(table: DataTableSchema, records: DataRecord[]): number;
/**
 * Records with sealed PRIVATE values awaiting the owner's unseal
 * step (owner sign-in with the seal key, or `kelik db unseal`),
 * which re-encrypts them under the password key.
 */
export declare function countSealedPending(table: DataTableSchema, records: DataRecord[]): number;
/** Names of PRIVATE fields holding non-empty plaintext in a record. */
export declare function plaintextPrivateFields(table: DataTableSchema, record: DataRecord): string[];
