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
import { getProp } from "../../ast.js";
import { DEFAULT_ROLES, effectivePermits, } from "../schema.js";
import { sha256 } from "../../proof.js";
/** Postgres type for a Kelik FIELD type. */
export function pgType(field) {
    switch (field.type.toUpperCase()) {
        case "NUMBER":
            return "numeric";
        case "MONEY":
            return "numeric(12,2)";
        case "DATE":
            return "date";
        case "BOOL":
            return "boolean";
        case "RELATION":
        case "OWNER":
            return "uuid";
        default:
            return "text";
    }
}
/**
 * SQL identifier for a Kelik name (table names use hyphens;
 * Postgres uses underscores). Allowlist, not escaping: anything
 * outside letters/digits/hyphen/underscore (quotes, semicolons,
 * whitespace, …) is refused outright, so a name that reached the
 * generator without semantic validation can never break out of
 * its quoted identifier in the migration the owner pastes into
 * the SQL editor.
 */
export function pgIdent(name) {
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) {
        throw new Error(`invalid SQL identifier "${name}": use letters, digits, hyphens and underscores, starting with a letter`);
    }
    return name.replace(/-/g, "_");
}
function sqlString(value) {
    return `'${value.replace(/'/g, "''")}'`;
}
function columnDef(field) {
    const parts = [`"${pgIdent(field.name)}" ${pgType(field)}`];
    // Spec 3.8: OWNER references the auth user and defaults to the
    // signed-in user so inserts never need to name their owner.
    // RELATION foreign keys are added after every table exists (see
    // foreignKeySql) so forward and self references work.
    if (field.owner) {
        parts.push(`references auth.users (id) on delete set null`);
        parts.push(`default auth.uid()`);
    }
    if (field.required)
        parts.push("not null");
    if (field.type.toUpperCase() === "CHOICE" && field.choices && field.choices.length > 0) {
        parts.push(`check ("${pgIdent(field.name)}" in (${field.choices.map(sqlString).join(", ")}))`);
    }
    return parts.join(" ");
}
/**
 * Foreign-key constraints for a table's RELATION fields (spec
 * 3.8), emitted after all tables are created so declaration order
 * never matters. Guarded so re-running the migration is safe.
 */
export function foreignKeySql(table) {
    const t = pgIdent(table.name);
    const lines = [];
    for (const field of table.fields) {
        if (field.relation === undefined)
            continue;
        const constraint = `kelik_${t}_${pgIdent(field.name)}_fk`;
        const onDelete = field.onDelete === "CASCADE" ? "cascade" : field.onDelete === "SETNULL" ? "set null" : "restrict";
        lines.push(`-- RELATION "${field.name}" → "${field.relation}" (on delete ${onDelete})`);
        lines.push(`do $$ begin if not exists (select 1 from pg_constraint where conname = '${constraint}') then alter table public."${t}" add constraint "${constraint}" foreign key ("${pgIdent(field.name)}") references public."${pgIdent(field.relation)}" (id) on delete ${onDelete}; end if; end $$;`);
    }
    return lines.join("\n");
}
/**
 * RLS policies from the table's PERMIT matrix (spec 3.8). Each
 * operation gets one policy per actor class: public (anon +
 * authenticated), authenticated (any signed-in user), owner-row
 * (the OWNER field equals auth.uid()), and one combined policy
 * for role actors. The 3.7 defaults (staff read/write, owner
 * delete) are just the default matrix, so unchanged tables keep
 * equivalent policies.
 */
export function permitPolicies(table) {
    const t = pgIdent(table.name);
    const permits = table.permits ?? effectivePermits(table);
    const ownerField = table.fields.find((f) => f.owner);
    const ownerCol = ownerField ? pgIdent(ownerField.name) : null;
    const lines = [];
    const emit = (name, body) => {
        lines.push(`drop policy if exists "${name}" on public."${t}";`);
        lines.push(`create policy "${name}" on public."${t}" ${body};`);
    };
    const roleCond = (roles) => roles.length === 1
        ? `public.kelik_role() = ${sqlString(roles[0])}`
        : `public.kelik_role() in (${roles.map(sqlString).join(", ")})`;
    const split = (actors) => ({
        roles: actors.filter((a) => a !== "public" && a !== "authenticated" && a !== "owner-row"),
        pub: actors.includes("public"),
        auth: actors.includes("authenticated"),
        own: actors.includes("owner-row") && ownerCol !== null,
    });
    const read = split(permits.read);
    if (read.pub)
        emit(`kelik ${t} public read`, `for select to anon, authenticated using (true)`);
    if (read.auth)
        emit(`kelik ${t} authenticated read`, `for select to authenticated using (true)`);
    if (read.own)
        emit(`kelik ${t} owner-row read`, `for select to authenticated using ("${ownerCol}" = auth.uid())`);
    if (read.roles.length > 0)
        emit(`kelik ${t} staff read`, `for select to authenticated using (${roleCond(read.roles)})`);
    // Non-staff writers are pinned in WITH CHECK, not just USING:
    // without it an anonymous/authenticated/owner-row insert could
    // name *another* user in the OWNER column (the auth.uid()
    // default only applies when the column is omitted) and, on
    // queue tables, insert or update itself straight to
    // status='approved'/'paid', bypassing moderation. Staff-role
    // policies below stay unpinned — moderators set status/owner.
    const ownerPin = ownerCol !== null ? `"${ownerCol}" is not distinct from auth.uid()` : null;
    const queuePin = table.submit === "queue" ? `status = 'pending'` : null;
    const nonStaffCheck = [ownerPin, queuePin].filter((c) => c !== null).join(" and ") || "true";
    const write = split(permits.write);
    if (write.pub) {
        emit(`kelik ${t} public insert`, `for insert to anon, authenticated with check (${nonStaffCheck})`);
        emit(`kelik ${t} public update`, `for update to anon, authenticated using (true) with check (${nonStaffCheck})`);
    }
    if (write.auth) {
        emit(`kelik ${t} authenticated insert`, `for insert to authenticated with check (${nonStaffCheck})`);
        emit(`kelik ${t} authenticated update`, `for update to authenticated using (true) with check (${nonStaffCheck})`);
    }
    if (write.own) {
        const ownCheck = queuePin ? `"${ownerCol}" = auth.uid() and ${queuePin}` : `"${ownerCol}" = auth.uid()`;
        emit(`kelik ${t} owner-row insert`, `for insert to authenticated with check (${ownCheck})`);
        emit(`kelik ${t} owner-row update`, `for update to authenticated using ("${ownerCol}" = auth.uid()) with check (${ownCheck})`);
    }
    if (write.roles.length > 0) {
        emit(`kelik ${t} staff insert`, `for insert to authenticated with check (${roleCond(write.roles)})`);
        emit(`kelik ${t} staff update`, `for update to authenticated using (${roleCond(write.roles)}) with check (${roleCond(write.roles)})`);
    }
    const del = split(permits.delete);
    if (del.pub)
        emit(`kelik ${t} public delete`, `for delete to anon, authenticated using (true)`);
    if (del.auth)
        emit(`kelik ${t} authenticated delete`, `for delete to authenticated using (true)`);
    if (del.own)
        emit(`kelik ${t} owner-row delete`, `for delete to authenticated using ("${ownerCol}" = auth.uid())`);
    if (del.roles.length > 0) {
        const name = del.roles.length === 1 && del.roles[0] === "owner" ? `kelik ${t} owner delete` : `kelik ${t} staff delete`;
        emit(name, `for delete to authenticated using (${roleCond(del.roles)})`);
    }
    return lines;
}
/** The profiles table + role helper every policy relies on. */
function profilesSql(roles) {
    const roleList = roles.map(sqlString).join(", ");
    return `-- Kelik Data (spec 3.7/3.8): roles for row-level security.
-- One row per Supabase Auth user. Set role to one of (${roles.join(", ")})
-- in the Supabase table editor after the user signs up.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'staff' check (role in (${roleList})),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
-- The role helper is security definer so policies can consult
-- profiles without recursing into profiles' own RLS (a policy on
-- profiles that subqueries profiles raises "infinite recursion
-- detected in policy" at query time).
create or replace function public.kelik_role()
returns text
language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;
revoke all on function public.kelik_role() from public;
grant execute on function public.kelik_role() to anon, authenticated;
drop policy if exists "kelik profiles self read" on public.profiles;
create policy "kelik profiles self read" on public.profiles
  for select to authenticated using (auth.uid() = id);
drop policy if exists "kelik profiles owner manage" on public.profiles;
create policy "kelik profiles owner manage" on public.profiles
  for all to authenticated
  using (public.kelik_role() = 'owner')
  with check (public.kelik_role() = 'owner');
`;
}
/** Union of declared ROLES across tables (defaults when none declare). */
export function projectRoles(tables) {
    const declared = tables.flatMap((t) => t.roles ?? []);
    if (declared.length === 0)
        return [...DEFAULT_ROLES];
    const ordered = [];
    for (const role of [...DEFAULT_ROLES, ...declared]) {
        if (declared.includes(role) && !ordered.includes(role))
            ordered.push(role);
    }
    for (const role of declared)
        if (!ordered.includes(role))
            ordered.push(role);
    return ordered;
}
function tableSql(table) {
    const t = pgIdent(table.name);
    const lines = [];
    lines.push(`-- DATA "${table.name}" (submit: ${table.submit}${table.public ? ", public reads" : ""}${table.live ? ", realtime" : ""})`);
    const columns = [
        `  id uuid primary key default gen_random_uuid()`,
        `  created_at timestamptz not null default now()`,
        `  updated_at timestamptz not null default now()`,
    ];
    if (table.submit === "queue") {
        columns.push(`  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'paid'))`);
    }
    for (const field of table.fields)
        columns.push(`  ${columnDef(field)}`);
    lines.push(`create table if not exists public."${t}" (\n${columns.join(",\n")}\n);`);
    lines.push(`alter table public."${t}" enable row level security;`);
    lines.push(`create or replace function public.kelik_touch_${t}() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;`);
    lines.push(`drop trigger if exists kelik_touch on public."${t}";`);
    lines.push(`create trigger kelik_touch before update on public."${t}" for each row execute function public.kelik_touch_${t}();`);
    lines.push(...permitPolicies(table));
    if (table.submit === "queue") {
        // Moderation queue: anyone may submit, but only as pending —
        // and only as themselves: an explicit OWNER value naming
        // another user is refused (anon submitters must leave it
        // null; signed-in submitters get their own uid).
        const ownerField = table.fields.find((f) => f.owner);
        const submitCheck = ownerField
            ? `status = 'pending' and "${pgIdent(ownerField.name)}" is not distinct from auth.uid()`
            : `status = 'pending'`;
        lines.push(`drop policy if exists "kelik ${t} public submit" on public."${t}";`);
        lines.push(`create policy "kelik ${t} public submit" on public."${t}" for insert to anon, authenticated with check (${submitCheck});`);
    }
    // Indexes (spec 3.8): relations, owner, queue status, and the
    // fields views filter/sort/search by.
    const indexFields = new Set(table.indexFields ?? []);
    for (const field of table.fields) {
        if (field.relation !== undefined || field.owner)
            indexFields.add(field.name);
    }
    if (table.submit === "queue")
        indexFields.add("status");
    for (const fieldName of [...indexFields].sort()) {
        const col = pgIdent(fieldName);
        lines.push(`create index if not exists "kelik_${t}_${col}_idx" on public."${t}" ("${col}");`);
    }
    if (table.live) {
        lines.push(`do $$ begin if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = '${t}') then alter publication supabase_realtime add table public."${t}"; end if; end $$;`);
    }
    return lines.join("\n");
}
/** One ACTION → one plpgsql RPC doing the decrement + insert atomically. */
export function actionRpcSql(action, tables) {
    const tableName = String(getProp(action.props, "TABLE")?.value ?? "");
    const decrement = String(getProp(action.props, "DECREMENT")?.value ?? "");
    const by = String(getProp(action.props, "BY")?.value ?? "qty") || "qty";
    const insertName = String(getProp(action.props, "INSERT")?.value ?? "");
    const fn = `kelik_${pgIdent(action.name)}`;
    const stock = pgIdent(tableName);
    const insertTable = tables.find((t) => t.name === insertName);
    const lines = [];
    lines.push(`-- ACTION "${action.name}": atomic ${decrement} decrement on ${tableName}${insertName ? ` + insert into ${insertName}` : ""}`);
    lines.push(`create or replace function public.${fn}(p_id uuid, p_${pgIdent(by)} numeric)`);
    lines.push(`returns uuid`);
    lines.push(`language plpgsql security definer set search_path = public`);
    lines.push(`as $$`);
    lines.push(`declare`);
    lines.push(`  v_new_id uuid;`);
    lines.push(`begin`);
    // A till action, not a customer one: callers need a write role
    // on the stock table (default owner/staff/kitchen). Merely
    // having a profile (e.g. a customer role for owner-row tables)
    // must not decrement stock or insert approved orders. When the
    // table's WRITE permit names no roles, any profiled caller may.
    const stockTable = tables.find((t) => t.name === tableName);
    const writeRoles = (stockTable?.permits ?? (stockTable ? effectivePermits(stockTable) : { write: [] })).write.filter((a) => a !== "public" && a !== "authenticated" && a !== "owner-row");
    if (writeRoles.length > 0) {
        const cond = writeRoles.length === 1
            ? `public.kelik_role() is distinct from ${sqlString(writeRoles[0])}`
            : `public.kelik_role() is null or public.kelik_role() not in (${writeRoles.map(sqlString).join(", ")})`;
        lines.push(`  if ${cond} then`);
        lines.push(`    raise exception 'kelik: staff sign-in required' using errcode = '42501';`);
        lines.push(`  end if;`);
    }
    else {
        lines.push(`  if public.kelik_role() is null then`);
        lines.push(`    raise exception 'kelik: sign-in required' using errcode = '42501';`);
        lines.push(`  end if;`);
    }
    // A negative quantity would *increase* stock (stock - -5) and
    // insert a negative-total order; zero is meaningless.
    lines.push(`  if p_${pgIdent(by)} is null or p_${pgIdent(by)} <= 0 then`);
    lines.push(`    raise exception 'kelik: quantity must be positive' using errcode = '22023';`);
    lines.push(`  end if;`);
    lines.push(`  update public."${stock}"`);
    lines.push(`     set "${pgIdent(decrement)}" = "${pgIdent(decrement)}" - p_${pgIdent(by)}`);
    lines.push(`   where id = p_id and "${pgIdent(decrement)}" >= p_${pgIdent(by)};`);
    lines.push(`  if not found then`);
    lines.push(`    raise exception 'kelik: insufficient stock' using errcode = 'P0001';`);
    lines.push(`  end if;`);
    if (insertTable) {
        const it = pgIdent(insertName);
        // Fill every insert-table field so NOT NULL constraints hold on
        // a real database. Sources, in order: exact name match on the
        // stock row; the sale conventions item ← name, quantity ← the
        // sold quantity, total ← price × quantity; then a type-true
        // empty value ('' / 0 / false / current_date).
        const stockFields = new Map((stockTable?.fields ?? []).map((f) => [f.name, f]));
        const qtyParam = `p_${pgIdent(by)}`;
        const cols = [];
        const vals = [];
        for (const field of insertTable.fields) {
            // OWNER columns fill from auth.uid() via their column default.
            if (field.owner)
                continue;
            cols.push(`"${pgIdent(field.name)}"`);
            if (stockFields.has(field.name)) {
                vals.push(`s."${pgIdent(field.name)}"`);
            }
            else if (field.relation !== undefined) {
                vals.push("null");
            }
            else if (field.name === "item" && stockFields.has("name")) {
                vals.push(`s."name"`);
            }
            else if (field.name === "quantity") {
                vals.push(qtyParam);
            }
            else if (field.name === "total" && stockFields.has("price")) {
                vals.push(`s."price" * ${qtyParam}`);
            }
            else if (field.type === "NUMBER" || field.type === "MONEY") {
                vals.push("0");
            }
            else if (field.type === "BOOL") {
                vals.push("false");
            }
            else if (field.type === "DATE") {
                vals.push("current_date");
            }
            else {
                vals.push("''");
            }
        }
        if (insertTable.submit === "queue") {
            cols.push(`"status"`);
            vals.push(`'approved'`);
        }
        lines.push(`  insert into public."${it}" (${cols.join(", ")})`);
        lines.push(`  select ${vals.join(", ")} from public."${stock}" s where s.id = p_id`);
        lines.push(`  returning id into v_new_id;`);
    }
    else {
        lines.push(`  v_new_id := p_id;`);
    }
    lines.push(`  return v_new_id;`);
    lines.push(`end;`);
    lines.push(`$$;`);
    lines.push(`revoke all on function public.${fn}(uuid, numeric) from public;`);
    lines.push(`grant execute on function public.${fn}(uuid, numeric) to authenticated;`);
    return lines.join("\n");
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
export function triggerSql(trigger, projectUrl) {
    const t = pgIdent(trigger.table);
    pgIdent(trigger.call);
    const fn = `kelik-${trigger.call}`;
    const trigFn = `kelik_trg_${t}_${trigger.event.toLowerCase()}_${pgIdent(trigger.call)}`;
    const url = `${projectUrl.replace(/\/+$/, "")}/functions/v1/${fn}`;
    const record = trigger.event === "DELETE" ? "OLD" : "NEW";
    return [
        `-- ON ${trigger.event} "${trigger.table}" CALL "${trigger.call}"`,
        `-- Requires: pg_net extension (Database → Extensions) and the deployed function ${fn}.`,
        `-- Replace <SERVICE_ROLE_KEY> below with the project's service-role key (Settings → API).`,
        `-- It is pasted only into your SQL editor — never into Kelik source.`,
        `create or replace function public.${trigFn}() returns trigger language plpgsql security definer set search_path = public as $$ begin perform supabase_functions.http_request(${sqlString(url)}, 'POST', '{"Content-Type":"application/json","Authorization":"Bearer <SERVICE_ROLE_KEY>"}', jsonb_build_object('event', TG_OP, 'table', TG_TABLE_NAME, 'record', to_jsonb(${record}))::text, '5000'); return ${record}; end $$;`,
        `drop trigger if exists ${trigFn} on public."${t}";`,
        `create trigger ${trigFn} after ${trigger.event.toLowerCase()} on public."${t}" for each row execute function public.${trigFn}();`,
    ].join("\n");
}
/**
 * Schedule SQL (spec 3.8): a pg_cron job invoking the function on
 * the cron expression via pg_net. Re-running replaces the job.
 */
export function scheduleSql(schedule, projectUrl) {
    pgIdent(schedule.name);
    pgIdent(schedule.call);
    const fn = `kelik-${schedule.call}`;
    const url = `${projectUrl.replace(/\/+$/, "")}/functions/v1/${fn}`;
    const job = `kelik-${schedule.name}`;
    return [
        `-- SCHEDULE "${schedule.name}" CRON "${schedule.cron}" CALL "${schedule.call}"`,
        `-- Requires: pg_cron + pg_net extensions and the deployed function ${fn}.`,
        `-- Replace <SERVICE_ROLE_KEY> below with the project's service-role key (Settings → API).`,
        `create extension if not exists pg_cron;`,
        `do $$ begin if exists (select 1 from cron.job where jobname = ${sqlString(job)}) then perform cron.unschedule(${sqlString(job)}); end if; end $$;`,
        `select cron.schedule(${sqlString(job)}, ${sqlString(schedule.cron)}, $$ select net.http_post(url := ${sqlString(url)}, headers := '{"Content-Type":"application/json","Authorization":"Bearer <SERVICE_ROLE_KEY>"}'::jsonb, body := ${sqlString(JSON.stringify({ event: "schedule", schedule: schedule.name }))}::jsonb) $$);`,
    ].join("\n");
}
/**
 * Public API view SQL (spec 3.8): a column-restricted view —
 * PRIVATE and ENCRYPTED fields never appear — granted to anon.
 * The view is the public read surface; the table itself keeps
 * its RLS. AUTHENTICATED APIs need no view (the table endpoint
 * under RLS is documented in API.md instead).
 */
export function apiViewSql(table) {
    const t = pgIdent(table.name);
    const columns = [
        `"id"`,
        `"created_at"`,
        `"updated_at"`,
        ...(table.submit === "queue" ? [`"status"`] : []),
        ...table.fields.filter((f) => !f.private && !f.encrypted).map((f) => `"${pgIdent(f.name)}"`),
    ];
    // Deliberately NOT security_invoker: the view is the column
    // gate. As invoker, anon would need a SELECT policy on the
    // base table — and RLS is row-level, so that policy would also
    // expose PRIVATE/ENCRYPTED columns through the table endpoint.
    // Running as the view owner with an explicit column list (and,
    // for queue tables, an approved/paid row filter so pending or
    // rejected submissions never leak) is the safe shape.
    // security_barrier stops predicate push-down leaking hidden
    // columns through crafted filter functions.
    const where = table.submit === "queue" ? ` where "status" in ('approved', 'paid')` : "";
    return [
        `-- API "${table.name}" PUBLIC: read-only public view (PRIVATE/ENCRYPTED columns excluded${table.submit === "queue" ? "; only approved/paid rows" : ""})`,
        `create or replace view public."kelik_api_${t}" with (security_barrier = true) as select ${columns.join(", ")} from public."${t}"${where};`,
        `grant select on public."kelik_api_${t}" to anon, authenticated;`,
    ].join("\n");
}
/** The full deterministic migration for a page's Supabase tables + actions. */
export function generateMigration(tables, actions, extras = {}) {
    const supabaseTables = tables.filter((t) => t.backend === "supabase");
    const projectUrl = supabaseTables.find((t) => t.supabase?.url)?.supabase?.url ?? "";
    const parts = [
        `-- Kelik Data migration (spec 3.8) — generated by kelik db create --backend supabase.`,
        `-- Paste into Supabase → SQL Editor, or save as supabase/migrations/<timestamp>_kelik_data.sql and run: supabase db push`,
        `-- Contains no secrets. Re-running is safe (policies are dropped and recreated).`,
        ``,
        profilesSql(projectRoles(supabaseTables)).trimEnd(),
    ];
    for (const table of supabaseTables) {
        parts.push(``, tableSql(table));
    }
    // Foreign keys after every table exists (spec 3.8).
    for (const table of supabaseTables) {
        const fk = foreignKeySql(table);
        if (fk !== "")
            parts.push(``, fk);
    }
    for (const action of actions) {
        parts.push(``, actionRpcSql(action, supabaseTables));
    }
    for (const api of extras.apis ?? []) {
        if (api.access !== "public")
            continue;
        const table = supabaseTables.find((t) => t.name === api.table);
        if (table)
            parts.push(``, apiViewSql(table));
    }
    for (const trigger of extras.triggers ?? []) {
        parts.push(``, triggerSql(trigger, projectUrl));
    }
    for (const schedule of extras.schedules ?? []) {
        parts.push(``, scheduleSql(schedule, projectUrl));
    }
    return `${parts.join("\n")}\n`;
}
/**
 * Deterministic UUID for a seed record (spec 3.10): Supabase ids
 * are uuids, so seed-N maps to a stable name-based UUID (the
 * same table + seed always yields the same id, making the seed
 * INSERTs idempotent and RELATION seeds resolvable).
 */
export function seedUuid(tableName, seedId) {
    const hex = sha256(`kelik-seed:${tableName}:${seedId}`);
    const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
/**
 * INSERT statements for RECORD seeds (spec 3.10), appended to the
 * migration after tables and foreign keys exist. RELATION seed
 * values naming a target seed id ("seed-1") resolve to that
 * seed's UUID. Queue tables seed as approved. Idempotent via
 * on conflict do nothing.
 */
export function generateSeedSql(tables, seedsByTable) {
    const parts = [];
    for (const table of tables) {
        const seeds = seedsByTable.get(table.name) ?? [];
        if (seeds.length === 0)
            continue;
        const t = pgIdent(table.name);
        for (const seed of seeds) {
            const columns = [`"id"`];
            const values = [sqlString(seedUuid(table.name, seed.id))];
            if (table.submit === "queue") {
                columns.push(`"status"`);
                values.push(sqlString("approved"));
            }
            for (const field of table.fields) {
                if (field.owner || field.private || field.encrypted)
                    continue;
                const value = seed.fields[field.name];
                if (value === undefined)
                    continue;
                columns.push(`"${pgIdent(field.name)}"`);
                const text = String(value);
                if (field.relation !== undefined && /^seed-\d+$/.test(text)) {
                    values.push(sqlString(seedUuid(field.relation, text)));
                }
                else if (field.type.toUpperCase() === "NUMBER" || field.type.toUpperCase() === "MONEY") {
                    // Numeric literals are emitted unquoted, so they are
                    // validated, never interpolated raw.
                    const numeric = text.replace(/^[£$€]/, "").trim();
                    if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(numeric)) {
                        throw new Error(`seed value for "${field.name}" is not a number: ${JSON.stringify(text)}`);
                    }
                    values.push(numeric);
                }
                else if (field.type.toUpperCase() === "BOOL") {
                    const bool = text.trim().toLowerCase();
                    if (bool !== "true" && bool !== "false") {
                        throw new Error(`seed value for "${field.name}" is not a boolean: ${JSON.stringify(text)}`);
                    }
                    values.push(bool);
                }
                else {
                    values.push(sqlString(text));
                }
            }
            parts.push(`insert into public."${t}" (${columns.join(", ")}) values (${values.join(", ")}) on conflict ("id") do nothing;`);
        }
    }
    if (parts.length === 0)
        return "";
    return `\n-- Seed records from RECORD blocks (spec 3.10), validated at compile time.\n${parts.join("\n")}\n`;
}
/**
 * Stripe webhook Edge Function snippet: verifies the Stripe
 * signature with the webhook secret (kept in Supabase secrets,
 * never in Kelik source) and marks the order paid using the
 * service-role key that only exists inside the function runtime.
 */
export function stripeWebhookSnippet(orderTable) {
    const t = pgIdent(orderTable);
    return `// Kelik Data (spec 3.7): Stripe webhook → mark order paid.
// Deploy: supabase functions deploy kelik-stripe-webhook --no-verify-jwt
// Secrets: supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...
// In Stripe → Developers → Webhooks, point the endpoint at this
// function's URL and subscribe to checkout.session.completed.
// Set each Payment Link's client_reference_id via the Kelik
// PAYBUTTON ORDER prop so the order id arrives here.
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") ?? "");
const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
);

Deno.serve(async (req) => {
  const signature = req.headers.get("stripe-signature") ?? "";
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "",
    );
  } catch {
    return new Response("invalid signature", { status: 400 });
  }
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const orderId = session.client_reference_id;
    if (orderId) {
      await supabase.from("${t}").update({ status: "paid" }).eq("id", orderId);
    }
  }
  return new Response("ok", { status: 200 });
});
`;
}
//# sourceMappingURL=sql.js.map