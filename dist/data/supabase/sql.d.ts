/**
 * Kelik Data Supabase backend (spec 3.7) — SQL generation.
 *
 * `kelik db create --backend supabase` turns the page's DATA
 * tables and ACTIONs into one deterministic Postgres migration:
 *
 *   - a `profiles` table (id → role: owner/staff/kitchen) used by
 *     every row-level-security policy;
 *   - one table per DATA block (id/created_at/updated_at + the
 *     declared FIELDs; queue tables also get `status`);
 *   - RLS enabled everywhere with policies:
 *       public read      — only tables declared PUBLIC TRUE
 *       staff read/write — profiles.role in (owner, staff, kitchen)
 *       owner write      — profiles.role = owner (update/delete)
 *       public insert    — queue tables, WITH CHECK status='pending'
 *                          (the Supabase equivalent of PR mode)
 *   - realtime publication for LIVE tables;
 *   - one plpgsql RPC per ACTION: atomic stock decrement +
 *     optional order insert in a single transaction.
 *
 * The generated SQL is idempotent-ish (create table if not
 * exists, drop policy if exists before create) so re-running a
 * migration after `kelik db migrate` is safe. It contains no
 * secrets: the anon key's power comes entirely from these
 * policies, and the service_role key is never needed by Kelik.
 */
import { type ActionNode } from "../../ast.js";
import { type ApiSchema, type DataFieldSchema, type DataRecord, type DataTableSchema, type FunctionSchema, type ScheduleSchema, type TriggerSchema } from "../schema.js";
/** Postgres type for a Kelik FIELD type. */
export declare function pgType(field: DataFieldSchema): string;
/**
 * SQL identifier for a Kelik name (table names use hyphens;
 * Postgres uses underscores). Allowlist, not escaping: anything
 * outside letters/digits/hyphen/underscore (quotes, semicolons,
 * whitespace, …) is refused outright, so a name that reached the
 * generator without semantic validation can never break out of
 * its quoted identifier in the migration the owner pastes into
 * the SQL editor.
 */
export declare function pgIdent(name: string): string;
/**
 * Foreign-key constraints for a table's RELATION fields (spec
 * 3.8), emitted after all tables are created so declaration order
 * never matters. Guarded so re-running the migration is safe.
 */
export declare function foreignKeySql(table: DataTableSchema): string;
/**
 * RLS policies from the table's PERMIT matrix (spec 3.8). Each
 * operation gets one policy per actor class: public (anon +
 * authenticated), authenticated (any signed-in user), owner-row
 * (the OWNER field equals auth.uid()), and one combined policy
 * for role actors. The 3.7 defaults (staff read/write, owner
 * delete) are just the default matrix, so unchanged tables keep
 * equivalent policies.
 */
export declare function permitPolicies(table: DataTableSchema): string[];
/** Union of declared ROLES across tables (defaults when none declare). */
export declare function projectRoles(tables: DataTableSchema[]): string[];
/** One ACTION → one plpgsql RPC doing the decrement + insert atomically. */
export declare function actionRpcSql(action: ActionNode, tables: DataTableSchema[]): string;
/** Extras beyond tables/actions for a full-stack migration (spec 3.8). */
export interface MigrationExtras {
    functions?: FunctionSchema[];
    triggers?: TriggerSchema[];
    schedules?: ScheduleSchema[];
    apis?: ApiSchema[];
}
/**
 * Trigger SQL (spec 3.8): a Postgres trigger per ON declaration
 * posting the changed row to the Edge Function through
 * supabase_functions.http_request (Supabase's DB-webhook helper,
 * backed by pg_net). The Authorization header carries a marked
 * placeholder: the owner pastes the service-role key in the SQL
 * editor (it never lives in Kelik source), and the generated
 * function accepts service-role callers as trusted DB calls.
 */
export declare function triggerSql(trigger: TriggerSchema, projectUrl: string): string;
/**
 * Schedule SQL (spec 3.8): a pg_cron job invoking the function on
 * the cron expression via pg_net. Re-running replaces the job.
 */
export declare function scheduleSql(schedule: ScheduleSchema, projectUrl: string): string;
/**
 * Public API view SQL (spec 3.8): a column-restricted view —
 * PRIVATE and ENCRYPTED fields never appear — granted to anon.
 * The view is the public read surface; the table itself keeps
 * its RLS. AUTHENTICATED APIs need no view (the table endpoint
 * under RLS is documented in API.md instead).
 */
export declare function apiViewSql(table: DataTableSchema): string;
/** The full deterministic migration for a page's Supabase tables + actions. */
export declare function generateMigration(tables: DataTableSchema[], actions: ActionNode[], extras?: MigrationExtras): string;
/**
 * Deterministic UUID for a seed record (spec 3.10): Supabase ids
 * are uuids, so seed-N maps to a stable name-based UUID (the
 * same table + seed always yields the same id, making the seed
 * INSERTs idempotent and RELATION seeds resolvable).
 */
export declare function seedUuid(tableName: string, seedId: string): string;
/**
 * INSERT statements for RECORD seeds (spec 3.10), appended to the
 * migration after tables and foreign keys exist. RELATION seed
 * values naming a target seed id ("seed-1") resolve to that
 * seed's UUID. Queue tables seed as approved. Idempotent via
 * on conflict do nothing.
 */
export declare function generateSeedSql(tables: DataTableSchema[], seedsByTable: Map<string, DataRecord[]>): string;
/**
 * Stripe webhook Edge Function snippet: verifies the Stripe
 * signature with the webhook secret (kept in Supabase secrets,
 * never in Kelik source) and marks the order paid using the
 * service-role key that only exists inside the function runtime.
 */
export declare function stripeWebhookSnippet(orderTable: string): string;
