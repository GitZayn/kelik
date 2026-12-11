/**
 * Kelik Website Builder (spec 3.8) — admin dashboard generator.
 *
 * `kelik admin --from page.kelik` reads the page's DATA schemas
 * and generates an admin app *as Kelik source* (dogfooding): the
 * output is an ordinary page with an ACCOUNT login, DATASTATS
 * panels, searchable/paginated DATATABLE browsers, a pending
 * moderation queue for `SUBMIT "queue"` tables, and add-record
 * DATAFORMs. Because the admin is generated source, it compiles
 * to both targets, carries the same proof record, and can be
 * edited by hand or in Kelik Studio afterwards.
 *
 * The admin reuses the page's DATA blocks verbatim (same
 * backends, fields, PERMITs), so GitHub, Supabase and
 * MySQL/PostgreSQL pages all get a working dashboard. When a
 * page mixes backends, the ACCOUNT login matches the first
 * table's backend; tables on other backends render read-only
 * with a note (one ACCOUNT declares one login provider).
 */
import type { ProgramNode } from "../ast.js";
import type { Diagnostic } from "../diagnostics.js";
/** Generate admin Kelik source from a parsed page program. */
export declare function generateAdminSource(program: ProgramNode): string;
/** Parse page source and generate its admin source. */
export declare function generateAdminFromSource(source: string): {
    source: string | null;
    diagnostics: Diagnostic[];
};
