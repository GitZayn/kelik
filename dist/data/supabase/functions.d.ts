/**
 * Kelik Data full-stack generation (spec 3.8): Edge Function
 * scaffolds for FUNCTION declarations and the API.md document for
 * API declarations.
 *
 * Kelik generates and validates the shell — typed row access,
 * auth checks, FIELD-derived input validation — and marks the
 * handler body for the owner to complete. It does not invent
 * business logic: a scaffold that pretended to send email or
 * charge cards would be a lie. Functions run on Supabase Edge
 * Functions; deploy with `supabase functions deploy kelik-<name>`.
 */
import { type ApiSchema, type DataTableSchema, type FunctionSchema } from "../schema.js";
/**
 * One FUNCTION → one Edge Function scaffold
 * (supabase/functions/kelik-<name>/index.ts).
 *
 * Auth model: callers present either a user JWT (AUTH "required"
 * verifies it with auth.getUser) or the service-role key (the
 * database trigger / cron path — generated trigger SQL carries a
 * placeholder the owner fills in their SQL editor). AUTH "none"
 * skips the user check but still validates input. Input is
 * validated against the table's FIELD definitions before the
 * handler runs; invalid input gets a 400 with field errors.
 */
export declare function edgeFunctionScaffold(fn: FunctionSchema, table: DataTableSchema | undefined): string;
/**
 * API.md (spec 3.8): the documented REST surface for API
 * declarations — endpoints, curl examples, filtering/pagination
 * parameters and rate-limit guidance. Deterministic.
 */
export declare function apiDoc(tables: DataTableSchema[], apis: ApiSchema[], projectUrl: string): string;
