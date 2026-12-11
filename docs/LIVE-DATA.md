# Live-Data Mode (spec 3.12)

Live-Data Mode makes Kelik pages **dynamic without giving up
static guarantees**: content bound to a backend updates on the
live site the moment it is edited in the admin — no rebuild —
while the page shell stays static, fast and SEO-safe.

```kelik
DATA "prices" GITHUB "owner/repo" LIVE
    REPO "public"
    FIELD "name" TEXT REQUIRED
    FIELD "price" MONEY REQUIRED
    RECORD
        "name" "Standard"
        "price" "45"
    END RECORD
END DATA

BODY
    MAIN
        H2 "Membership prices"
        BIND "prices"
            TEMPLATE
                H3 "{name}"
                P "From £{price} per month"
            END TEMPLATE
        END BIND
    END MAIN
END BODY
```

## How it works

1. **Snapshot first.** The build bakes the current rows into
   the HTML (from the `RECORD` seeds, refreshed at build time
   when `kelik.json` has a `"live"` block). Search engines,
   no-JS visitors and first paint all see real content — the
   same content the runtime later refreshes. This is not
   cloaking: the runtime only ever shows the same fields with
   fresher values, never different claims.
2. **Runtime refresh.** When a binding is live, the page ships
   a small runtime (only then — non-live pages are unchanged).
   It fetches the collection JSON, validates the whole payload
   against the typed `FIELD` schema, and swaps the rows in
   place in a single frame with the container height held, so
   the swap causes no layout shift. `REFRESH "60"` re-fetches
   on an interval; `window.KelikLive.refresh()` forces one.
3. **Failure keeps the snapshot.** Offline, backend down,
   malformed JSON, or one schema-invalid row: the whole
   payload is rejected and the last good snapshot stays. There
   is no error UI — visitors simply see the last known-good
   content. `data-kelik-live-state` on the binding element
   reports `snapshot` / `fresh` for observability.
4. **Backend values are untrusted input.** Rows render through
   text nodes and an attribute allowlist (http/https/mailto/
   tel/relative URLs), exactly like compiled content. A
   hostile `<img onerror>` in a text field shows as literal
   text. QA proves this (`live-xss`).

Caching follows stale-while-revalidate semantics: the snapshot
is the stale copy shown instantly; the fetch revalidates in
the background. Responses may carry an `ETag` (the runtime
sends `If-None-Match` and treats 304 as "unchanged") and the
payload envelope may carry a `version`/`rev` number.

## Marking content live

- `DATA "prices" GITHUB "owner/repo" LIVE` — the whole
  collection is live-bound (or a `LIVE TRUE` prop line).
- `BIND "prices" LIVE` — one binding is live even when the
  table is not.
- A `BIND` without live still renders its snapshot at build
  time (useful for build-refreshed content with no runtime).

Do not confuse this with `DATATABLE ... LIVE TRUE` (spec 3.7),
which is Supabase realtime for data *panels*. Live-Data is
about page *content* freshness.

## BIND templates

`TEMPLATE` holds one row's markup. `{field}` placeholders are
substituted from each row; `{{` is a literal brace.
Placeholders may appear in leaf text (headings, paragraphs)
and in the `URL`, `SOURCE`, `SRC`, `ALT`, `CAPTION`, `TEXT`,
`LABEL` and `TITLE` props of `IMAGE`/`LINK`/`BUTTON`.
Template nodes: leaves, containers, `IMAGE`, `LINK`, `BUTTON`,
`USE`, `EFFECT`. Forms, inputs, data views and nested `BIND`
are excluded (KL3126) — live content is display content.

Binding props: `EMPTY "..."` (note shown when there are no
rows), `REFRESH "60"` (seconds; `0` = fetch once, otherwise
15–3600), `CLASS`, `ID`.

Only public fields can be bound: `PRIVATE`, `ENCRYPTED`,
`OWNER` and `PASSWORD` fields are excluded from the live
projection and referencing one is KL3124.

## Backends and read URLs

Configure the read route in `kelik.json`:

```json
{ "live": { "backend": "github", "repo": "owner/repo" } }
{ "live": { "backend": "supabase", "url": "https://ref.supabase.co", "anonKey": "..." } }
{ "live": { "backend": "github", "readUrl": "https://api.example.com/live" } }
```

- **GitHub**: reads `https://raw.githubusercontent.com/<repo>/<branch>/data/<table>.json`
  (the Kelik TableFile shape). The repository must be public
  (KL3125) — record it with `kelik db create` or `REPO "public"`.
- **Supabase**: reads PostgREST `…/rest/v1/<table>?select=*&order=created.asc`
  with the anon key. The table needs `PUBLIC TRUE` (RLS
  public-select policy); RLS stays the security boundary.
- **readUrl override**: `<readUrl>/<table>.json` in the live
  envelope `{ table, version, rows }` — for self-hosted APIs
  and `kelik live serve`. https required (http only for
  localhost).
- **SQL backends** read `<apiUrl>/live/<table>` from the
  generated API.

`kelik build` fetches each live table and bakes the freshest
valid rows; any fetch failure falls back to the `RECORD`
seeds with a warning — a build never fails because a backend
is down.

## Writes

Admin edits write through one server-side gate:

```ts
import { liveWrite } from "kelik/dist/live/write.js";

const result = await liveWrite(tableSchema, rows, target, { expectedRev });
// target: { kind: "supabase", url, serviceKey }
//       | { kind: "github", repo, branch?, token }
//       | { kind: "local", file }
//       | { kind: "mysql" | "postgres", connection }  (spec 3.14)
```

`liveWrite` validates the full replacement row set against
the typed schema first (unknown fields and bad types are
rejected — the browser's validation is never trusted), then:

- **Supabase**: PostgREST upsert with the service key from the
  environment. JSON bodies only — parameterised by
  construction; the service key never ships to the browser.
- **GitHub**: Contents API commit of `data/<table>.json` with
  a rev check, so two editors cannot silently clobber each
  other (a stale `expectedRev` is a conflict, not an
  overwrite).
- **Local**: a JSON store file (runs on this computer).
- **MySQL / Postgres** (spec 3.14): parameterised replace
  (DELETE + bound-parameter INSERTs in a transaction) against
  the prefixed tables created by Studio's database setup;
  reads for visitors go through the generated API's
  `GET /live/<table>` route. See docs/DATABASES.md.

Secrets come from the environment (`KELIK_SUPABASE_SERVICE_KEY`,
`KELIK_GITHUB_TOKEN`), never from source or `kelik.json`.

### REST shape (Editor admin contract)

The Studio/Editor admin talks to this shape; `kelik live
serve` implements it locally:

| Route | Behaviour |
| --- | --- |
| `GET /api/live/:table` | `{ table, version, rows }` + `ETag: "v<version>"`; `If-None-Match` → 304. Public. |
| `GET /api/live/:table.json` | Same payload (the `readUrl` shape). |
| `PUT /api/live/:table` | Body `{ rows, version? }` → `{ ok, version }`; 422 `{ errors }` on schema failure; 409 on rev conflict. |
| `POST /api/live/:table/rows` | Body `{ row }` → appends one validated row. |
| `DELETE /api/live/:table/rows/:id` | Removes one row. |

Writes require authentication (the Editor's session auth in
production; `kelik live serve` uses an `x-kelik-admin` token
for local use). Every write is schema-validated server-side
via `liveWrite` before it reaches the backend.

## Try it locally

```bash
kelik live serve examples/live-gym
```

Builds the project against the local endpoint, seeds the
store from the `RECORD` snapshots, and serves the site plus
`/api/live/:table`. PUT a new price, reload — it is live, and
`dist/` was never rebuilt.

## Guarantees

- **Proof**: the proof record carries `live.bindings` (table,
  live flag, backend, row count, snapshot SHA-256, fields) and
  `live.runtime`. `kelik verify` re-derives the bindings from
  the document, recomputes the snapshot hash, validates the
  snapshot rows, and checks the runtime is present exactly
  when a live binding exists.
- **QA** (`kelik qa`): `live-snapshot`, `live-runtime`,
  `live-urls` (static) and `live-freshness`, `live-fallback`,
  `live-cls`, `live-xss`, `live-schema` (browser, via route
  interception against a mock backend).
- **Canvas target**: bind scenes carry snapshot rows plus the
  template; the canvas runtime rebuilds the scene from fresh
  rows and redraws. The SEO mirror keeps the snapshot text —
  the freshness contract is: mirror = last build snapshot;
  runtime content = the same fields, fresher. A rebuild
  (which `kelik build` does automatically from the backend)
  re-syncs the mirror.

## Error codes

KL3121 unknown BIND table · KL3122 unknown placeholder field ·
KL3123 read URL unresolved · KL3124 protected field bound ·
KL3125 live read not public · KL3126 invalid template ·
KL3127 invalid LIVE/REFRESH value · KL3128 live table without
schema/snapshot · KL3129 BIND inside FORM. `kelik explain
KL3121` prints the fix for each.

## Known limits

- Live content is display-only: no live form fields or
  per-visitor personalisation (that is what DATAFORM/DATATABLE
  and accounts are for).
- Row counts can change between snapshot and live data; the
  swap holds the container height for one frame to avoid
  layout shift, but a page whose live section grows a lot will
  still reflow below the fold — design live sections with
  headroom.
- The canvas mirror refreshes on rebuild, not at runtime
  (crawlers see the snapshot; visitors see fresh values).
- `kelik live serve` is a local development server (token auth, no
  TLS). Production writes go through the Editor admin.
