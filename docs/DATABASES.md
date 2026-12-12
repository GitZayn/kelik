# Choosing your database (spec 3.14)

Kelik Studio's **Database** section lets the site owner choose
where the site's data — prices, reviews, posts, form records —
lives. Five choices, one per site, switchable later:

| Backend | Best for |
| --- | --- |
| **GitHub** | Free and simple — data lives as files in a public GitHub repository, with full history. |
| **Supabase** | Free tier with logins and realtime — hosted Postgres with an API. |
| **MySQL** | Your existing hosting — the database your host already gives you. |
| **Postgres** | Advanced — your own Postgres server or a hosted one. |
| **Local** | Runs on this computer — a full database with no hosting account needed. |

## The 5-minute database setup (MySQL / Postgres)

1. In your hosting control panel, create a database and a user
   for it. Give the user access to **this database only**
   (CREATE, ALTER, SELECT, INSERT, UPDATE, DELETE).
2. In Studio → Database, pick MySQL or Postgres and fill in
   the five fields: **Database name**, **Username**,
   **Password**, **Database host** (default `localhost`),
   **Table prefix** (default `kelik_`). Port defaults to 3306
   (MySQL) or 5432 (Postgres); tick SSL if your server offers
   it.
3. **Test connection** — plain-language result either way.
4. **Preview tables** — exactly what Kelik will create
   (`kelik_prices`, `kelik_users`, …). Kelik only ever adds
   tables and columns; it never deletes or changes existing
   data.
5. **Run the installation** — Kelik tests again, creates the
   tables, seeds them with your site's current content, and
   shows the success screen.

The table prefix (letters, numbers, underscores; KL3141)
applies to every generated table, so one database can hold
several sites.

## Where things live

- `kelik.json` `"database"` records the choice and
  **identifiers only** (host, database name, username, prefix,
  port, SSL). A password in that block is KL3140 — Kelik
  refuses to build with it.
- The password lives server-side: localhost Studio keeps it in
  `.kelik-editor/database.json` (owner-only permissions,
  excluded from publish snapshots); the live API reads
  `KELIK_DB_BACKEND`, `KELIK_DB_HOST`, `KELIK_DB_PORT`,
  `KELIK_DB_NAME`, `KELIK_DB_USER`, `KELIK_DB_PASSWORD`,
  `KELIK_DB_PREFIX`, `KELIK_DB_SSL` from its environment.
- Published pages and proof records never contain credentials.
  The proof records the backend name only.

## How data flows

- **Writes**: admin edits, blog publishing and Live-Data all
  write through one server-side gate (`liveWrite`): rows are
  validated against the typed `DATA` schema first, then
  written. SQL writes are parameterised by construction —
  values travel as bound parameters, identifiers come only
  from the validated schema.
- **Publishing** with a Studio-chosen backend pushes every
  table's current rows to it and records `lastSync`.
- **Reads**: visitors' browsers read live rows from the
  generated API's `GET /live/<table>` route (PUBLIC tables
  only; PRIVATE/ENCRYPTED/OWNER/PASSWORD fields never leave
  the API). Record the API address in the Database section
  ("API address") so `kelik.json` gains the read route. Until
  then, pages show the publish-time snapshot (KL3145 warning)
  and publishing keeps them current.
- **Health**: the Database section shows connection status,
  per-table row counts, storage size and the last sync time.

## Switching databases

Pick a different backend and choose **Copy data and switch**.
Kelik reads every table from the old backend, validates it,
writes it to the new one, reads it back and compares row
counts and content hashes. If anything differs (KL3144), the
site stays on the old database — which a switch never
modifies. Keep the old database as a fallback until you are
happy, then remove it whenever you like.

## Supabase discipline

Choosing Supabase shows a checklist in Studio: run the
generated SQL, turn **Row Level Security ON** for every
table, add a public SELECT policy only to tables marked
`PUBLIC TRUE`, and keep the service key on the server (it is
stored with the credentials, never in `kelik.json` or page
files). The anon key stays in `kelik.json` `"supabase"` —
public by design, with RLS as the boundary.

## Error codes

KL3140 secret in `kelik.json` · KL3141 invalid table prefix ·
KL3142 connection refused (plain reason given) · KL3143
destructive change refused (additive-only guard) · KL3144
switch verification failed · KL3145 database not configured /
read route not recorded yet. `kelik explain KL3140` prints the
fix for each.

## Known limits

- MySQL/Postgres drivers (`mysql2`, `pg`) install with Kelik
  as optional dependencies; a `--no-optional` install must add
  the driver before Studio can connect (the error says so).
- Live browser reads need the generated API deployed
  (`kelik db create --backend mysql|postgres` writes it,
  prefix-aware) — Studio alone cannot serve visitors.
- Scheduled blog posts still appear at the next publish after
  their date (unchanged from 3.13).


## Studio logins (3.20.5)

One Studio, one website: each website has its own Studio, its
own database, its own logins and its own one-time setup. My
Sites is only a launcher for separate Studios. Database setup
comes first; the owner login is then created and stored hashed
in that database (never plain text, never Kelik-central).
Local/GitHub logins are labelled local-only with a warning.
Owner recovery is a one-time code shown once at setup; Kelik
cannot reset a lost login.
