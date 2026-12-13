# Feature checklist — INTERNAL ONLY, never public copy

Owner checklist, 2026-12-13, tracked against the internal
benchmark in `docs/WP-PARITY-MAP.md` and the Builder audit in
`docs/BUILDER-GAP.md`. Public website copy describes Kelik
features in Kelik's own words only and never names or compares
the benchmark. This file is the honest scoreboard: if a row
says missing, it is missing.

Status key:

- **Shipped** — model + Studio UI, in a released version
  (3.20.10 unless noted), per the parity map.
- **Shipped 3.20.11** — pure, tested model in `src/studio/`
  (this batch), **not yet wired into either Studio UI**. It
  does not count as owner-visible until the screens land in
  both Studios with screenshot proof.
- **Missing** — not built. Named plainly, no softening.

## Dashboard home

| Feature | Status | Notes |
| --- | --- | --- |
| At-a-glance counts (pages, posts, media, comments, shop, users…) | Shipped 3.20.11 | `dashboard.ts` `atAGlance` — only supplied counts render; pending work flagged. UI in both Studios. |
| Activity feed (recent posts/comments/orders/edits) | Shipped 3.20.11 | `activityFeed` + relative times. Caller supplies events from the website's own store; no event log exists yet to feed it. |
| Quick draft (jot, list, publish into a post) | Shipped 3.20.11 | `createQuickDraft` / `publishQuickDraft` → existing post shape. Widget UI in both Studios. |
| Screen options (show/hide widgets, persisted per user) | Shipped 3.20.11 | `ScreenOptions` persisted shape + `toggleWidget` / `visibleWidgets`, role-gated. Storage wired. |
| Help tabs | Shipped 3.20.11 | `helpTabs` content for dashboard + generic fallback. Only the dashboard screen has real copy so far. |
| Toolbar (view site, new post/page/media, comments, orders, profile) | Shipped 3.20.11 | `toolbarItems(role)`, capability-gated via users.ts. |
| Command palette (fuzzy search screens/actions, keyboard) | Shipped 3.20.11 | `searchCommands` + `moveCommandSelection`; 23 built-in commands. Ctrl+K in both Studios. |

## Content types, taxonomies, custom fields

| Feature | Status | Notes |
| --- | --- | --- |
| Register custom content type (slug, label, supports) | Shipped 3.20.11 | `content-types.ts` `registerContentType`; reserved slugs refused. |
| Custom taxonomies, hierarchical + flat | Shipped 3.20.11 | Parent rules, cycle refusal, term tree, descendant filtering. |
| Custom fields (text/number/date/select/bool/url/media) | Shipped 3.20.11 | Schema + per-value validation, defaults, required, bounds. No repeater/group/relationship field types yet — **missing**. |
| Entry CRUD in a JSON store shape | Shipped 3.20.11 | Create/read/update/delete/list/search/filter/sort. Store lives in the website's own database/local store — no central registry. DB table wiring + admin screens pending. |
| Archive + single permalinks | Shipped 3.20.11 | `archivePermalink` / `entryPermalink`, custom base, clash refusal. Build-time page generation for entries is **missing** — entries do not render on the site yet. |
| Admin UI for types/fields/entries | Shipped 3.20.11 | Screens in both Studios. |

## Block types audit (Builder palette vs mature set)

The Builder palette (`BLOCK_PALETTE`, `src/builder/kelik-builder.ts`)
has **22 blocks**. The benchmark's block editor ships ~105 core
blocks (parity map inventory). The language underneath is wider
than the palette (84 commands in `grammar.json`), so several
"missing" blocks exist as language commands with no palette
entry — those are marked *(language only)*.

### In the palette today (22)

Heading, Text, Image, Button, Columns, Section, Product grid,
Form, Video, Spacer, Testimonial, Pricing, FAQ, Gallery,
Countdown, Contact & map, Container, Slider, Tabs, Accordion,
Custom code, Shop. Plus patterns library + synced blocks,
navigator, per-device CSS panel (3.20.9–3.20.10).

### Missing from the palette — named honestly

Content:

- **List** *(language only: `LIST`/`ITEM`)* — no palette block.
- **Quote / Pullquote** — missing entirely.
- **Table** *(language only: `TABLE`/`ROW`/`CELL`)* — no palette block.
- **Code / Preformatted / Verse** *(language only: `CODE`)* — "Custom code" is not a code-display block.
- **Details / disclosure** — Accordion covers part of this; no single details block.
- **Footnotes** — missing.
- **Separator / divider** — Spacer exists; a ruled separator block does not.
- **Buttons (row of buttons)** — single Button only.
- **Media & text** (side-by-side media + copy) — approximable with Columns, no dedicated block.
- **Cover** (full-bleed image with overlay content) — Section background image approximates it; no cover block.

Layout:

- **Group / Row / Stack** — Container + Columns approximate; no row/stack with justification controls as blocks.
- **Grid** — flex/grid controls exist in the CSS panel; no grid block.
- **Page break / read-more** — missing.

Media:

- **Audio** — missing.
- **File / download button** — missing.
- **Embed (generic oEmbed: maps, social, documents)** — Video + Contact & map only; no generic embed block.
- **Social links / icons row** — missing as a block.

Dynamic / site (the biggest gap):

- **Query loop** (list posts/products/entries with filter/sort/pagination) — **missing**; BIND/DATATABLE over typed data is the language-level cousin, no Builder block. This also blocks rendering custom content-type entries.
- **Post family**: post title, post content, excerpt, featured image, date, author, categories, tags, next/previous post — all missing as blocks (blog pages are generated, not block-composed).
- **Site family**: site title, site logo, site tagline — missing as blocks.
- **Navigation block** — menus screen shipped; no navigation block to place.
- **Comments family**: comments list, comment form as blocks — comments system shipped; block forms missing.
- **Search block, login/out block, page list, archives list, categories list, tag cloud, latest posts, latest comments, calendar, RSS block, avatar** — all missing.
- **Template-part / pattern block placement in templates** — patterns insert in pages; template editing is model-only (below).
- **Shortcode-equivalent block** — missing (extension components are the nearest mechanism).
- **Reusable/synced block** — shipped (synced blocks, 3.20.10).

Builder workflow gaps remain as listed in `docs/BUILDER-GAP.md`:
navigator rename/lock, style-only paste, classes manager,
transitions/transforms, animation timing, position controls,
history panel, inline canvas text editing, drag between
containers, responsive widths beyond phone/desktop, find/replace.
None of those closed in this batch.

## Media edit

| Feature | Status | Notes |
| --- | --- | --- |
| Media library, variants, alt, folders, bulk alt, search | Shipped | 3.20.10 (media.ts + media-depth.ts). |
| Crop in browser | Shipped | Existing library crop. |
| Crop/rotate/scale/flip **plans** (transform maths, validation) | Shipped 3.20.11 | `media-edit.ts` `planMediaEdit`; arbitrary-angle rotation bounding box, aspect crops with focal point, upscale refusal. |
| Regenerated sizes (thumbnail/medium/large/full) | Shipped 3.20.11 | `regenerateSizesList`, never upscales; metadata apply preserves alt/folder/usage. |
| Pixel execution for rotate/scale/flip + size regeneration | Shipped 3.20.11 UI | Media edit screen both Studios; hosted canvas applies, editor plan-labelled where backend cannot. |
| Attachment detail depth, replace-file-keeping-URL | Missing | Per parity map. |

## Themes: install / upload / child / preview

| Feature | Status | Notes |
| --- | --- | --- |
| Built-in themes (layout-different presets), customise, global styles, live preview | Shipped | 3.20.10 (themes.ts + global-styles). |
| Theme manifest validation, zip import (unsafe refused) | Shipped (server) + Shipped 3.20.11 | Server: `validateThemeManifest` / `themeManifestFromZip`. This batch: `theme-library.ts` `validateThemeUpload` mirrors the rules browser-side so both Studios refuse before upload. |
| Install into a library (no auto-activate, clash-safe ids) | Shipped 3.20.11 | `installTheme`. Library screen + persistence wiring pending. |
| Child themes (parent + overrides merge, recursive) | Shipped 3.20.11 | `createChildTheme` / `resolveTheme`; loop + bad-override refusal. UI pending. |
| Preview on a copy with diff summary, discard | Shipped 3.20.11 | `previewTheme` / `discardThemePreview`; original state never mutated. |
| Activate with English risk warning + confirmation | Shipped 3.20.11 | `activateTheme` refuses without `confirmed`; warning names what changes. |
| Theme variations, font library depth | Font library shipped 3.20.11 | Picker in Builder; theme variations still open. |
| Delete theme (active/parent protection) | Shipped 3.20.11 | `deleteTheme`. |

## Site editor: templates + parts

| Feature | Status | Notes |
| --- | --- | --- |
| Layout/header/footer/sidebar template editing (Builder) | Shipped | builder-remaining.ts `listTemplates` / `applyTemplateEdit`, both Studios. |
| Templates list: home/single/archive/page/404/search/index | Shipped 3.20.11 | `site-editor.ts`; seeded starter fragments, clearly marked `seeded`. |
| Template parts list (header/footer/sidebar/partial), discovered from project | Shipped 3.20.11 | `siteEditorFromProject` reuses `listTemplates`; real partials replace seeds with file paths kept. |
| Edit part / edit template with risk warnings | Shipped 3.20.11 | Empty/script refusal; header/footer edits warn site-wide. |
| Assign template to a page or post/content type | Shipped 3.20.11 | `assignTemplate`; resolution page > post type > kind > index fallback. |
| Revert template/part to default | Shipped 3.20.11 | Assignments survive a template revert. |
| Site-editor UI + publish wiring for seeded templates | UI shipped 3.20.11 | Templates/parts screens both Studios; single/archive/404/search generation from edited templates still limited — named remainder. |

## Rest of the parity map (unchanged this batch)

Shipped in 3.20.10 and not re-audited here: pages/posts depth,
users/roles/capabilities, comments, menus, widgets, settings
screens, permalinks/redirects, patterns/synced blocks, global
styles, shop, booking, form builder, SEO screen, content REST
API model + scoped keys, site health, import/export.

Still missing (from `docs/WP-PARITY-MAP.md` ongoing list):
extension hooks depth, pattern marketplace, query-loop block,
inline canvas editing, drag between containers, navigator
rename/lock, style-only paste, classes manager,
transitions/transforms, animation timing, position controls,
history panel, booking reminders/payments, form payments,
application passwords, autosave/post formats/sticky, live
SSL/host health probing, migration from other platforms,
hosted public content-API serving. Multisite: never —
1 website = 1 Studio is the product.

## This batch, in one line

Five pure models (`dashboard.ts`, `content-types.ts`,
`media-edit.ts`, `theme-library.ts`, `site-editor.ts`) +
43 tests. **No Studio screen changed.** The honest next step
for every "Shipped 3.20.11" row above is UI wiring in both
Studios with screenshot proof (desktop + 390) before it can
be called shipped.

## 3.20.12 completion pass (2026-12-13)

Closed: all missing palette blocks (69 total, 28 new language
commands incl. AUDIO/FOOTNOTES/PULLQUOTE/post family/comments/
site family); repeater/group/relationship fields; entry DB
tables (auto-created) + archive/single/term page generation;
booking reminders send via owner https endpoint (2xx only);
real server Trash; layer comments survive structural edits;
hosted Studio connects to the website's own Studio server;
media attachment detail + replace-keeping-URL plan; theme
variations; single/archive/404/search template generation;
extension hooks registry; application passwords; autosave,
post formats, sticky; live TLS probing (unknown on failure);
migration import (WXR + HTML); hosted content-API handler;
provider-hosted form/booking payment links (return never marks
paid).

Honest remainder (named, not zero): dynamic blocks need build
snapshot rows supplied by CLI/Studio wiring or they render
fallback text; entry pages + SQL save/load not yet called from
publish/CLI/editor API; group/repeater/relationship field UI
in Studios pending; hooks have no call sites yet; app-password
storage/UI, autosave editor wiring, variations UI, attachment
detail UI/persistence, migration apply UI + media fetching,
hosted API server mount, payment webhook endpoint + signature
verification, pattern marketplace. Multisite: never.
