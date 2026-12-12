# Kelik Studio & the per-site admin (3.11)

Kelik 3.11 ships **one app for everything** and **an admin panel
inside every site**:

- **Kelik Studio** — `kelik editor` starts it on your computer.
  My Sites, Create Website (brief wizard), Edit (click-to-edit),
  Admin (lists, colours, settings), Publish & History, Settings.
  First run walks you through setup step by step.
- **Per-site admin** — every site built with `"admin": true` in
  `kelik.json` gets its own panel at `dist/admin/`, like wp-admin
  per site. It works on localhost (served by `kelik editor`) and
  live (talking to a small backend). The client edits **content
  only** — text, photos, lists (prices, passes, reviews), brand
  colours, phone/email/hours. Layout and code stay in Studio.

Publishing is always the same pipeline: **build with the real
compiler → Kelik's proof check (`kelik verify`) must pass →
deploy**. A failed proof keeps the old live site untouched and
shows the owner the reason in plain language. A broken site can
never go live.

## Quickstart (localhost)

```bash
npx kelik editor            # in your project folder, or:
kelik editor [folder]       # a folder of sites, or one site
```

Open http://localhost:4317. First run asks you to create the
admin account (username + password + authenticator-app MFA —
mandatory), then the setup guide walks you through creating or
opening your first site. On Windows the same command works in
PowerShell/CMD after `npm i -g kelik` (or use `npx`).

Publish on localhost writes `dist/` (plus `admin/` and host
headers). Edits are saved to the project files as drafts; the
badge shows "Draft changes waiting" until you publish. History
keeps a snapshot of every publish in `.kelik-history/` — "Go
back to this" restores the exact previous output.

## Creating a site

**Create Website** asks a few questions (business type, name,
town, phone, services with prices, photos, colours), builds the
site with the AI Generation Engine, runs the proof check, and
lists anything that still needs your real details (TODOs). Fix
them in Edit, then publish. Photos you upload are resized and
cleaned automatically.

## Editing (client view)

- **Edit** — click any text or photo in the preview. Type, save.
  Photos: upload + describe the photo (alt text). Everything is
  a draft until Publish.
- **Admin → Lists** — prices, passes, reviews, services: add,
  edit, remove rows. Fields are typed: a price must be a number,
  an email must look like an email. Wrong values are explained
  in plain language ("This price needs a number like 38").
- **Admin → Colours** — brand colour pickers wired to the site's
  design tokens.
- **Admin → Settings** — phone, email, address, hours (the
  BUSINESS details shown across the site and in search results).
- **Publish** — Building… Checking… Live ✓, with the proof
  summary (pages, size, checks passed). Publishing asks for your
  password + MFA code again if you signed in a while ago.
- **History** — every publish, with one-click rollback, plus an
  activity log (who changed what, when).

Problems are explained plainly, with a **Fix it for me** button
where Kelik knows the fix. Anything that would break the proof
check blocks publishing — never silently.

## Going live: the site's own admin

Two pieces make live editing work:

1. **The panel** — `dist/admin/` (static, ships with the site).
   It contains no secrets.
2. **The backend** — a small API that holds the credentials and
   does the building. Static hosting alone cannot protect an
   admin, so the backend is required for live editing.

### GitHub route (recommended, implemented)

Edits are committed to the site's GitHub repo; your host
(Vercel/Netlify) redeploys `dist/` automatically.

1. Put the site project in a GitHub repo; connect it to your
   host with output directory `dist`.
2. Deploy `editor/api/` as a small Vercel project (see its
   README): a fine-grained GitHub token limited to that one
   repo (Contents read/write), plus admin credentials from
   `gen-credentials.mjs` (password hash + TOTP + session secret
   in env vars).
3. In `kelik.json`:
   ```json
   "admin": true,
   "adminBackend": { "type": "github", "owner": "you", "repo": "client-site", "branch": "main", "apiUrl": "https://admin-api.example.com" }
   ```
4. Publish once. The panel at `https://client-site.example/admin/`
   now logs the owner in (password + MFA), edits, and publishes
   via commit → host redeploy. Every publish is a Git commit —
   a tamper-evident record — and rollback republishes an older
   snapshot as a new commit.

### Supabase route (documented alternate)

Supabase can store site sources with rebuilds via the same API
shape. It is not wired in 3.11; when it ships it must satisfy
the RLS rules in EDITOR-SECURITY.md (RLS on every table, CI
gate, `service_role` server-only, anon-key test returns zero
private rows). The compiler already rejects `service_role` in
browser code (KL3030) and emits RLS policies for DATA tables.

## Handing a site to a client

1. Publish the site (localhost or live).
2. Give the client their admin link (`/admin/`) and the login
   you created for them; have them add the MFA code to their
   authenticator app on first sign-in.
3. Tell them: "Edit anything, then press Publish. If something
   can't go live, the panel explains why — your site never
   breaks."

## Power Pack sections (3.13)

Studio's left menu gains five sections — **Themes**
(presets + customise with a contrast guarantee),
**Posts** (blog CMS with draft/publish/schedule, RSS and
article SEO), **Media** (hardened uploads, in-browser
crop, alt text, automatic responsive sizes),
**Extensions** (one-click registry installs behind the
build gate) and **Menus** (page order, labels,
visibility). Every mutation is snapshot → apply → full
build → restore-on-failure, so none of them can break a
site or bypass proof/verify. Full guide:
docs/STUDIO-POWER.md; spec: SPEC §13.17
(KL3130–KL3137).

## Shop section (3.20.1)

Studio's left menu always carries **Shop** — including on a
site with no `SHOP` block yet, where it shows the setup flow:
store name, currency/country, checkout routes (Cash on
Delivery, WhatsApp orders, your own Stripe/PayPal public
payment links), an optional orders endpoint on your own
backend, tax basics, and the first product (an empty shop
cannot publish, KL3164). With the shop on, the same screen
manages settings, products, discount codes, shipping and tax
blocks, and shows orders/customers/reports with honest empty
states — orders live on the merchant backend, never in Kelik.
Every edit writes page source through the build gate; a failed
gate leaves the source untouched. Payment settings are
owner-only and secret-key patterns are refused.

## Limits (honest)

- Header/footer text shared by all pages (the layout) is edited
  in Studio, not the client admin — v1 scope.
- Click-to-edit matches visible text to source text; anything
  unmatched is still editable in the "Text on this page" list.
- No email password reset by design (it would bypass MFA).
  Recovery: on localhost delete `.kelik-editor/auth.json` (or
  `.kelik-studio/auth.json`) and run setup again; live, rotate
  the env credentials.
- Live mode needs the backend API; a purely static deploy can
  serve the site but cannot accept live edits.
- Canvas-target sites preview in the editor as HTML (editing is
  identical; publish uses the site's real target).

See EDITOR-SECURITY.md for the threat model and the test suite
that backs every claim here.

## Builder, Pages, themes and risk alerts (3.20.1)

**Builder** is always in the sidebar: pick a page, drag blocks
to reorder, click a block to edit its text and style, add
blocks from the palette, preview desktop/phone, undo/redo.
Changes are drafts; Publish is verify-gated.

**Pages** (formerly Menus): Add page (title + optional address,
blank or duplicate), Duplicate, Delete page (refused while
other pages link to it; home page protected), menu order and
labels. New pages appear in every menu and open in Builder.

**Themes** are layout themes, not colour swaps: Editorial,
Bold Commerce, Minimal Portfolio, Warm Local Business, Dark
Studio, Classic Corporate. Import a theme (kelik-theme.json or
.zip; validated, unsafe content refused, preview before
apply), export the current theme, or duplicate it by exporting,
renaming and re-importing. Retired colour-only themes map to
the closest layout theme with a migration note.

**Risk alerts:** every risky action warns in plain English
first. Switching or disconnecting the database asks you to
export first (your decision), warns that live data stops, data
can be lost and reconnecting is needed, and requires an
understand checkbox (typed DISCONNECT for disconnect). Theme
apply, publish overwrite, rollback and deletes warn the same
way. Cancel always keeps everything as it is.


## Studio logins (3.20.5)

One Studio, one website: each website has its own Studio, its
own database, its own logins and its own one-time setup. My
Sites is only a launcher for separate Studios. Database setup
comes first; the owner login is then created and stored hashed
in that database (never plain text, never Kelik-central).
Local/GitHub logins are labelled local-only with a warning.
Owner recovery is a one-time code shown once at setup; Kelik
cannot reset a lost login.
