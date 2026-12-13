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

import {
  labelFor,
  relationLabelField,
  type ApiSchema,
  type DataFieldSchema,
  type DataTableSchema,
  type FunctionSchema,
} from "../schema.js";
import { pgIdent } from "./sql.js";

/** TypeScript type for a Kelik FIELD type in generated scaffolds. */
function tsType(field: DataFieldSchema): string {
  switch (field.type.toUpperCase()) {
    case "NUMBER":
    case "MONEY":
      return "number";
    case "BOOL":
      return "boolean";
    default:
      return "string";
  }
}

function tsFieldName(field: DataFieldSchema): string {
  return pgIdent(field.name);
}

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
export function edgeFunctionScaffold(fn: FunctionSchema, table: DataTableSchema | undefined): string {
  const fields = table?.fields ?? [];
  const rowFields = fields
    .map((f) => `  ${tsFieldName(f)}: ${tsType(f)}${f.required ? "" : " | null"};`)
    .join("\n");
  const validators = fields
    .filter((f) => !f.owner)
    .map((f) => {
      const name = tsFieldName(f);
      const lines: string[] = [];
      if (f.required) {
        lines.push(`  if (input.${name} === undefined || input.${name} === null || input.${name} === "") errors.push("${labelFor(f.name)} is required");`);
      }
      if (f.type === "EMAIL") {
        lines.push(`  if (input.${name} && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(String(input.${name}))) errors.push("${labelFor(f.name)} must be an email address");`);
      }
      if (f.type === "NUMBER" || f.type === "MONEY") {
        lines.push(`  if (input.${name} !== undefined && input.${name} !== null && Number.isNaN(Number(input.${name}))) errors.push("${labelFor(f.name)} must be a number");`);
      }
      if (f.type === "DATE") {
        lines.push(`  if (input.${name} && !/^\\d{4}-\\d{2}-\\d{2}$/.test(String(input.${name}))) errors.push("${labelFor(f.name)} must be a date (YYYY-MM-DD)");`);
      }
      if (f.type === "CHOICE" && f.choices && f.choices.length > 0) {
        lines.push(`  if (input.${name} && ![${f.choices.map((c) => JSON.stringify(c)).join(", ")}].includes(String(input.${name}))) errors.push("${labelFor(f.name)} must be one of: ${f.choices.join(", ")}");`);
      }
      if (f.relation !== undefined) {
        lines.push(`  if (input.${name} && !/^[0-9a-f-]{36}$/i.test(String(input.${name}))) errors.push("${labelFor(f.name)} must be a ${f.relation} record id");`);
      }
      return lines.join("\n");
    })
    .filter((s) => s !== "")
    .join("\n");
  const authCheck =
    fn.auth === "required"
      ? `  // AUTH "required": a user JWT must verify, unless the caller
  // is the database itself (service-role key from a trigger/cron).
  // NOTE: any signed-in user passes this check — caller.role
  // carries their profiles role (or "authenticated" when they
  // have no profile row); gate staff-only logic on it explicitly.
  // The supabase client below uses the service-role key and
  // bypasses row-level security, so never insert/update with
  // caller-supplied ids or owner fields without checking them
  // against caller.id first.
  const authHeader = req.headers.get("Authorization") ?? "";
  const bearer = authHeader.replace(/^Bearer\\s+/i, "");
  let caller: { id: string; role: string } | null = null;
  if (serviceRoleKey !== "" && timingSafeEqual(bearer, serviceRoleKey)) {
    caller = { id: "database", role: "service_role" };
  } else {
    const { data, error } = await supabase.auth.getUser(bearer);
    if (error || !data.user) return json({ error: "sign-in required" }, 401);
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .maybeSingle();
    caller = { id: data.user.id, role: profile?.role ?? "authenticated" };
  }`
      : `  // AUTH "none": public endpoint. Input is still validated
  // below, but anyone on the internet can call this — the
  // supabase client uses the service-role key and bypasses
  // row-level security, so the handler must treat every input
  // field as attacker-controlled. Database-originated calls
  // (trigger/cron) are still recognised by the service-role key.
  const authHeader = req.headers.get("Authorization") ?? "";
  const bearer = authHeader.replace(/^Bearer\\s+/i, "");
  const caller =
    serviceRoleKey !== "" && timingSafeEqual(bearer, serviceRoleKey)
      ? { id: "database", role: "service_role" }
      : { id: "anonymous", role: "anon" };`;
  return `// Kelik Data (spec 3.8): FUNCTION "${fn.name}" — generated scaffold.
// Table: ${fn.table}. Deploy: supabase functions deploy kelik-${fn.name}
// Invoke from ON triggers / SCHEDULE jobs, or POST directly:
//   POST ${"${SUPABASE_URL}"}/functions/v1/kelik-${fn.name}
//   Authorization: Bearer <user JWT or service-role key>
//   { "record": { ... } }  (trigger payloads carry the changed row)
//
// Kelik generated the shell: typed row access, auth check and
// FIELD-derived validation. The handler body marked TODO is
// yours — Kelik does not invent business logic.
import { createClient } from "npm:@supabase/supabase-js@2";

const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceRoleKey);

export interface ${pascal(fn.table)}Row {
  id: string;
  created_at: string;
  updated_at: string;
${rowFields}
}

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= (ea[i] as number) ^ (eb[i] as number);
  return diff === 0;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Validate handler input against the FIELD definitions of "${fn.table}". */
function validate(input: Record<string, unknown>): string[] {
  const errors: string[] = [];
${validators || "  // No field rules beyond presence."}
  return errors;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
${authCheck}

  let payload: Record<string, unknown> = {};
  try {
    const text = await req.text();
    if (text.length > 65536) return json({ error: "request body too large" }, 413);
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return json({ error: "expected a JSON body" }, 400);
  }
  // Trigger payloads carry the changed row as payload.record;
  // direct calls send the fields themselves.
  const input = (
    payload.record && typeof payload.record === "object" ? payload.record : payload
  ) as Record<string, unknown>;
  const errors = validate(input);
  if (errors.length > 0) return json({ error: "invalid input", details: errors }, 400);

  // TODO (${fn.name}): your business logic here.
  // Examples: send a confirmation email, update related rows,
  // write a summary. Typed access to "${fn.table}":
  //   const { data, error } = await supabase
  //     .from("${pgIdent(fn.table)}")
  //     .select("*")
  //     .eq("id", String(input.id ?? ""))
  //     .single();
  // The caller is available as caller.id / caller.role.

  return json({ ok: true, function: "${fn.name}", table: "${fn.table}", caller: caller.role });
});
`;
}

function pascal(name: string): string {
  return name
    .split(/[-_]+/)
    .filter((p) => p !== "")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
}

/**
 * API.md (spec 3.8): the documented REST surface for API
 * declarations — endpoints, curl examples, filtering/pagination
 * parameters and rate-limit guidance. Deterministic.
 */
export function apiDoc(
  tables: DataTableSchema[],
  apis: ApiSchema[],
  projectUrl: string,
): string {
  const base = projectUrl.replace(/\/+$/, "") || "https://your-ref.supabase.co";
  const lines: string[] = [
    "# Kelik Data API",
    "",
    `Project: ${base}`,
    "",
    "Generated by `kelik db create --backend supabase` from the page's API declarations.",
    "The anon key below is public by design — row-level security decides what it may do.",
    "Never use the service_role secret key in client code.",
    "",
  ];
  for (const api of apis) {
    const table = tables.find((t) => t.name === api.table);
    if (!table) continue;
    const t = pgIdent(table.name);
    const publicFields = table.fields.filter((f) => !f.private && !f.encrypted);
    lines.push(`## ${table.name} (${api.access})`, "");
    if (api.access === "public") {
      lines.push(
        `Read-only public view \`kelik_api_${t}\` — PRIVATE/ENCRYPTED columns are excluded by the view itself.`,
        "",
        "```bash",
        `curl "${base}/rest/v1/kelik_api_${t}?select=*&order=created_at.desc&limit=50" \\`,
        `  -H "apikey: <ANON_KEY>" -H "Authorization: Bearer <ANON_KEY>"`,
        "```",
        "",
        `Columns: id, created_at, updated_at${table.submit === "queue" ? ", status" : ""}${publicFields.length ? `, ${publicFields.map((f) => pgIdent(f.name)).join(", ")}` : ""}.`,
        "",
      );
    } else {
      lines.push(
        "Table endpoint under row-level security: callers see and change only what the table's PERMIT matrix allows their role.",
        "",
        "```bash",
        `# List (signed-in user token; anon sees only what PERMIT allows)`,
        `curl "${base}/rest/v1/${t}?select=*&order=created_at.desc&limit=50&offset=0" \\`,
        `  -H "apikey: <ANON_KEY>" -H "Authorization: Bearer <USER_JWT>"`,
        "",
        `# Filter / search / sort (PostgREST query params)`,
        `curl "${base}/rest/v1/${t}?select=*&status=eq.pending&order=created_at.desc" \\`,
        `  -H "apikey: <ANON_KEY>" -H "Authorization: Bearer <USER_JWT>"`,
        "",
        `# Create`,
        `curl -X POST "${base}/rest/v1/${t}" \\`,
        `  -H "apikey: <ANON_KEY>" -H "Authorization: Bearer <USER_JWT>" \\`,
        `  -H "Content-Type: application/json" -H "Prefer: return=representation" \\`,
        `  -d '{ ${table.fields.filter((f) => !f.owner).map((f) => `"${pgIdent(f.name)}": ${exampleValue(f)}`).join(", ")} }'`,
        "",
        `# Update / delete one row`,
        `curl -X PATCH "${base}/rest/v1/${t}?id=eq.<id>" -H "apikey: <ANON_KEY>" -H "Authorization: Bearer <USER_JWT>" -H "Content-Type: application/json" -d '{ }'`,
        `curl -X DELETE "${base}/rest/v1/${t}?id=eq.<id>" -H "apikey: <ANON_KEY>" -H "Authorization: Bearer <USER_JWT>"`,
        "```",
        "",
      );
      const relations = table.fields.filter((f) => f.relation !== undefined);
      for (const rel of relations) {
        const target = tables.find((x) => x.name === rel.relation);
        const label = target ? pgIdent(relationLabelField(target)) : "id";
        lines.push(
          `Join ${rel.relation}: \`?select=*,${pgIdent(rel.relation as string)}(${label})\` embeds the related row (foreign key \`${pgIdent(rel.name)}\`).`,
          "",
        );
      }
    }
  }
  lines.push(
    "## Pagination, filtering, rate limits",
    "",
    "- Page with `limit`/`offset` (or the `Range` header) and ask for totals with `Prefer: count=exact` — never load a whole table to render one screen.",
    "- Filter server-side (`field=eq.value`, `field=ilike.*text*`, `or=(a.ilike.*q*,b.ilike.*q*)`) and sort with `order=field.desc`; Kelik indexes RELATION, OWNER, status and view FILTER/SORT/SEARCH fields.",
    "- Supabase free tier: 500 MB database and generous API request allowances for a small business; projects pause after 7 days without activity. Pro ($25/mo) removes the pause and raises limits. PostgREST itself is stateless — the practical ceiling is database CPU, so keep queries indexed and paginated.",
    "- The GitHub backend has no query API: it loads whole tables (bounded by the compiler's record caps) and filters client-side. Move read-heavy or growing tables to Supabase.",
    "",
  );
  return `${lines.join("\n")}\n`;
}

function exampleValue(field: DataFieldSchema): string {
  switch (field.type.toUpperCase()) {
    case "NUMBER":
    case "MONEY":
      return "1";
    case "BOOL":
      return "true";
    case "DATE":
      return '"2026-01-01"';
    case "CHOICE":
      return JSON.stringify(field.choices?.[0] ?? "");
    case "RELATION":
      return '"<related-record-id>"';
    default:
      return '""';
  }
}
