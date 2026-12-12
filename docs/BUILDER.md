# Kelik Website Builder — ecosystem architecture (spec 3.8)

Kelik 3.8 turns the language + generation engine into a
**website builder ecosystem**: the same `.kelik` source can be
written by an agent, edited visually in Kelik Studio, backed
by four database backends, and administered through a
generated dashboard. This document maps the pieces and states
what each one honestly does.

## The 8 capabilities

| # | Capability | Where it lives | Status |
|---|------------|----------------|--------|
| 1 | Multi-page projects | `LAYOUT`/`INCLUDE`/`PAGES` + tokens (3.5); Studio page list | Done — Studio edits multi-page projects |
| 2 | Reusable components + design system | `COMPONENT`/`USE` (3.8) + `STYLES`/`CLASS` + tokens (3.4/3.5); Studio palette + component library | Done |
| 3 | Advanced responsive CSS | Class variants `HOVER`/`MOBILE`/`TABLET`, breakpoint props (3.4); Studio breakpoint switcher + property panel | Done |
| 4 | Backend runtime + API routes | Kelik Data runtimes; `FUNCTION`/`API` (3.8); generated SQL API; Studio data panel + API docs view | Done |
| 5 | Auth + permissions | `ACCOUNT` logins (`github`/`supabase`/`api`), `ROLES`/`PERMIT`, owner-row scope; Studio role simulator (preview only) | Done |
| 6 | MySQL/PostgreSQL connectors | `DATA … MYSQL\|POSTGRES` + generated serverless API + SQL runtime (3.8) | Done (mock-verified; owner deploy documented) |
| 7 | Admin dashboard generator | `kelik admin` → Kelik-source admin app (3.8) | Done (E2E on Supabase + SQL mocks) |
| 8 | Visual drag-and-drop editor | Kelik Studio (`studio/dist`) over the AST printer (3.8) | Done (section-card DnD; see limits) |

Plus the code-level robustness pass: `docs/ROBUSTNESS.md`
maps every documented feature to its implementing module and
tests, with reproduced verdicts.

## How the pieces fit

```
                 ┌──────────────────────────────┐
   brief.json ──▶│  Engine (3.6)                │──▶ project (.kelik files)
                 │  generate → repair → QA      │
                 └──────────────────────────────┘
                              │  ▲
                 ┌────────────▼──┴─────────────┐
   agent / CLI ─▶│  Compiler (lexer → AST →    │──▶ HTML / canvas + proof
                 │  expand → semantic → codegen)│
                 └────────────▲────────────────┘
                              │ AST printer (round-trip)
                 ┌────────────┴────────────────┐
                 │  Kelik Studio (visual editor)│
                 └─────────────────────────────┘

   DATA blocks ──▶ kelik db create ──▶ GitHub repo DB
                                   ──▶ Supabase migration (RLS)
                                   ──▶ SQL schema + generated API
   DATA blocks ──▶ kelik admin ──────▶ admin.kelik (dashboard)
```

**One source of truth.** Studio never invents a second
document model: visual edits rewrite `.kelik` text through
the AST printer (`src/printer.ts`), deterministically, and
the preview recompiles that text. `tests/studio.test.ts`
proves drag-reorder + text edit round-trips to source and
recompiles identically.

**Components are compile-time.** `COMPONENT`/`USE` expand in
`src/expand.ts` (after `INCLUDE`s), so codegen, proof and
both targets see plain body nodes. Props substitute
`{{name}}` placeholders; one `SLOT` takes the `USE`
children. Diagnostics KL3070–KL3072 carry machine fixes.

**One DATA language, four backends.** The author switches
one word — `GITHUB`, `SUPABASE`, `MYSQL`, `POSTGRES` — and
keeps the same `FIELD`s, views, `PERMIT`s and forms.
`DATASTATS` aggregates identically everywhere. Backends
differ only in where enforcement lives: GitHub (client-side
encryption + repo visibility), Supabase (RLS), SQL (the
generated API).

**The generated SQL API is the security boundary.** Browsers
never hold database credentials. The API core
(`src/data/sql/api-template.ts`) binds every value as a
parameter, allowlists identifiers from the schema, verifies
PBKDF2 password hashes, issues HMAC tokens, strips
`PRIVATE` fields for callers who may not see them, scopes
owner-row reads/writes, forces queue submissions to
`pending`, and reserves status changes to moderators.
`ENCRYPTED` values pass through as ciphertext.

**Admin is dogfooding.** `kelik admin`
(`src/builder/admin.ts`) emits ordinary Kelik source —
`DATASTATS`, editable `DATATABLE`s with search/pagination/
joins, a pending queue, add forms — reusing the page's
`DATA` blocks verbatim. It compiles to both targets, can be
edited in Studio, and is E2E-tested: login → approve order
→ stats update, on both the Supabase mock and the generated
SQL API.

## Module map (3.8 additions)

| Module | Role |
|--------|------|
| `src/expand.ts` | `COMPONENT`/`USE` expansion (KL3070–3072) |
| `src/data/sql/sqlgen.ts` | MySQL/Postgres DDL generation |
| `src/data/sql/api-template.ts` | Generated API core + Vercel/Worker wrappers |
| `src/data/sql/runtime.ts` | Browser runtime for SQL backends (`window.KelikSql`) |
| `src/builder/admin.ts` | Admin dashboard generator |
| `src/builder/studio-core.ts` | Studio's pure section-edit operations |
| `studio/` | Kelik Studio web app (`studio/dist` is the deployable build) |
| `tests/components.test.ts` | Component expansion + diagnostics + round-trip |
| `tests/sql-connectors.test.ts` | SQL DDL, API core vs mock executor, SQL admin E2E |
| `tests/admin.test.ts` | Admin generation + restaurant E2E |
| `tests/studio.test.ts` | Studio round-trip stability |
| `docs/ROBUSTNESS.md` | Feature → module → tests audit |

## Kelik Builder (visual page builder in Studio)

Kelik the language (compiler/engine) and Kelik Studio (the CMS
built on it) are distinct layers; **Kelik Builder** is Studio's
visual page builder, and the UI labels it that way. Builder's
block palette (heading, text, image, button, columns, section,
product grid, form, video, spacer, testimonial, pricing, FAQ,
gallery, countdown, contact & map, shop) inserts ordinary Kelik
language blocks — drag-and-drop or click to add, drag to reorder,
duplicate/remove, click a block in the list or the live preview to
edit text, colours (live contrast verdict: pass ≥4.5:1, warn
3–4.5:1 per KL3051, fail below 3:1), 8-point spacing (presets +
snap), alignment and image alt in the side panel. Desktop /
Tablet / Mobile-390 preview, undo/redo (Ctrl+Z / Ctrl+Shift+Z,
typing coalesced), keyboard block operations (Enter, Alt+arrows,
Delete, Ctrl+D) with focus-ring-only styling.

Save writes the page's `.kelik` language source and records a
saved version; **Publish proceeds only when the gate passes** —
zero compile errors, the proof record verifies, and no Builder
validation failure — then marks that version published and
downloads the compiled page (deploy stays the Deploy plan's job).
Rollback restores the previous saved version. The pure model is
`src/builder/kelik-builder.ts`, the Studio surface is
`studio/builder.js` + `studio/builder.css`, tests are
`tests/builder.test.ts`.

## Honest limits

- **SQL backends are mock-verified**, not run against a live
  MySQL/Postgres server in CI. The generated `SETUP.md`
  carries the owner's deploy steps; `kelik db status`
  verifies the deployed API + database reachability.
- **Studio drag-and-drop** (Kelik Builder) adds and reorders
  block cards with HTML5 DnD; it is not a free-form pixel canvas,
  and blocks are top-level page nodes (no nesting blocks inside
  blocks). Breakpoint edits write generated classes, keeping
  source deterministic. Preview click-to-select maps compiled
  top-level elements to blocks and stays inert when counts do not
  line up. Contact & map links out to a maps URL — the language
  has no map-embed command. Saved/published versions live in the
  browser (localStorage) plus the downloaded `.kelik`/HTML files;
  there is no server-side version store yet.
- **Role simulator** previews what owner/staff/public see;
  it does not authenticate or enforce — enforcement is the
  backend's job (RLS / generated API / GitHub visibility).
- **Admin on mixed-backend pages**: one `ACCOUNT` declares
  one login, so tables on other backends are read-only in
  the generated admin (noted in the page itself).
- **SQL migrations** are create-if-not-exists; changing a
  column on an existing table needs a reviewed
  `ALTER TABLE` (the generated guide says so).
