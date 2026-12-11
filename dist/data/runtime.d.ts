/**
 * Kelik Data (spec 3.3) — generated browser runtime.
 *
 * The runtime is a fixed, deterministic JavaScript string: all
 * per-page data arrives through the embedded JSON config
 * (<script type="application/json" id="kelik-data-config">), so
 * compile output stays byte-identical for identical input.
 *
 * Behaviour:
 *   - Mounts into [data-kelik-table] panels (static skeleton emitted
 *     by both targets; on canvas the panels are DOM overlays).
 *   - Sign-in bar (when ACCOUNT is declared): GitHub token +
 *     password + optional owner seal key. Sign-in is transactional:
 *     the token, repository visibility and the password (stored
 *     verifier or decrypt-probe) are all verified before anything
 *     is stored or unlocked; a wrong password never encrypts new
 *     data. Failed attempts back off exponentially; the session
 *     auto-locks after 15 minutes idle. The token is stored only
 *     in localStorage, encrypted under an HKDF-separated token key
 *     (format v2; v1 blobs migrate on sign-in); it is sent only to
 *     the GitHub API. The seal private key is kept in memory only.
 *   - PRIVATE fields are AES-GCM encrypted in the browser before
 *     any direct write (format v2: PBKDF2-600k, AAD-bound to
 *     repo/table/record/field, padded; v1 values decrypt and are
 *     upgraded on sign-in). Repository visibility is re-checked
 *     before every write, not just at sign-in.
 *   - Records carry a monotonic `rev`; merges order by
 *     (rev, updated, content hash) and surface same-rev conflicts.
 *     Deletes write tombstones. Offline writes queue locally
 *     (already encrypted) and replay through the same merge.
 *   - Repository JSON is sanitized on load (inert ids, schema
 *     fields only, size caps); malformed files fail closed.
 *   - SUBMIT "pr" seals PRIVATE fields to the owner's X25519
 *     public key (schema.json `sealKey`, fetched at submission
 *     time; a compiled-in SEALKEY pin outranks it) with an
 *     ephemeral keypair + HKDF-SHA256 + AES-GCM, so a submission
 *     branch never carries plaintext. When WebCrypto X25519 is
 *     unavailable (feature-detected), anonymous PR submission of
 *     PRIVATE fields is refused with an honest warning — sign-in/
 *     direct mode or a newer browser is required; there is no
 *     plaintext fallback.
 *   - Owner sign-in with the seal key unseals sealed values and
 *     re-encrypts them under the password key, then commits.
 *   - Reads fall back to a localStorage cache with an honest
 *     "offline — showing last synced records" banner.
 *   - Writes use SHA optimistic concurrency with merge-retry.
 *   - SUBMIT "pr" opens a branch + Pull Request; signed-out visitors
 *     on a public repository get a prefilled GitHub issue link.
 *   - All record text is rendered with textContent (never innerHTML),
 *     so stored records cannot inject markup.
 *
 * Programmatic API (also used by the UI):
 *   window.KelikData = { ready, unlock, lock, addRecord,
 *                        submitForm, getRecords, refresh, state }
 *   unlock(password, token, sealKey?) — sealKey is the owner's
 *   base64 seal private key (optional; unseals pending submissions).
 */
import type { PageNode } from "../ast.js";
import { type ActionSchema, type ApiSchema, type DataTableSchema, type FunctionSchema, type PaymentSchema, type ScheduleSchema, type TriggerSchema } from "./schema.js";
export interface DataConfig {
    v: 1;
    account: boolean;
    /** ACCOUNT LOGIN value ("github" | "supabase"), null without ACCOUNT. */
    login: string | null;
    tables: DataTableSchema[];
    actions: ActionSchema[];
    payments: PaymentSchema[];
    /** FUNCTION declarations (spec 3.8) — carried for verify/docs. */
    functions?: FunctionSchema[];
    /** Trigger declarations (spec 3.8). */
    triggers?: TriggerSchema[];
    /** SCHEDULE declarations (spec 3.8). */
    schedules?: ScheduleSchema[];
    /** API declarations (spec 3.8). */
    apis?: ApiSchema[];
}
export declare function dataConfigFromAst(page: PageNode): DataConfig | null;
/** The embedded config script tag (deterministic, `<`-escaped). */
export declare function dataConfigScript(config: DataConfig): string;
export declare const DATA_CSS: string;
/** The fixed runtime source. Deterministic: no interpolation of page data. */
export declare function buildDataRuntime(): string;
