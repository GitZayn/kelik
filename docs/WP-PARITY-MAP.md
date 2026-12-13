# Parity map — INTERNAL ONLY, never public copy

Owner directive 2026-12-13: "sab daalo is mein, bas backend Kelik
wala hoga, baaki sab same." Benchmark studied from the official
WordPress 7.2 download (wordpress.org/latest.zip, extracted to
`~/workspace/research/wordpress-reference/`, 4,127 files, 142 MB).
Clean-room rule: learn features/structure only, write Kelik's own
code, never copy code verbatim, respect GPL. Public website copy
never names or compares the benchmark.

## What the benchmark contains (inventory from its files)

- **Admin:** 95 wp-admin PHP screens — dashboard, posts, media,
  pages, comments, appearance (themes, customizer, widgets, menus,
  theme editor, fonts), plugins (install, editor), users (list,
  add, profile), tools (import, export, site health, privacy),
  settings (general, writing, reading, discussion, media,
  permalinks, privacy), site editor, updates.
- **Database:** 12 core tables (posts, postmeta, users, usermeta,
  comments, commentmeta, terms, term_taxonomy, term_relationships,
  termmeta, options, links) + multisite tables. Everything is a
  post type + meta: post, page, attachment, revision, nav_menu_item,
  custom_css, customize_changeset, oembed_cache, user_request,
  wp_block, wp_template, wp_template_part, wp_global_styles,
  wp_navigation, wp_font_face/family. Taxonomies: category, post_tag,
  nav_menu, link_category, post_format.
- **Roles/capabilities:** administrator, editor, author, contributor,
  subscriber; ~70 granular capabilities checked per action.
- **Block editor:** ~105 core blocks (paragraph, heading, image,
  gallery, columns, group, cover, buttons, query loop, navigation,
  comments family, post family, site title/logo, social links,
  spacer, separator, table, embed, html, shortcode, pattern,
  template-part…), patterns library, reusable blocks (synced),
  global styles (theme.json), style variations, font library,
  template/template-part editing (site editor), revisions, autosave.
- **Customizer:** site identity, colours, header/background image,
  menus, widgets, homepage settings, additional CSS, live preview
  with selective refresh, changesets (draft/schedule customizer).
- **Menus/widgets:** menu locations, nested items, auto-add pages;
  widget areas + 20 core widgets, block widgets.
- **Media:** library grid/list, upload, edit image (crop/scale/
  rotate), attachment pages, sizes, alt/caption/description.
- **Comments:** moderation queue, approve/spam/trash, threaded,
  avatars, discussion settings, comment forms.
- **Plugins/themes:** install/activate/update/delete, editors,
  hooks architecture (580 actions + 1,643 filters in core alone),
  shortcodes, widgets API, REST API (49 controllers), XML-RPC,
  oEmbed, cron, rewrite/permalink rules, multisite network admin.
- **Default theme:** block theme — templates, parts (header/footer/
  sidebar), ~60 patterns, style variations, theme.json tokens.

## Kelik today vs benchmark

| System | Kelik today | Gap |
| --- | --- | --- |
| Pages/posts | Pages + Posts + categories/tags manager, featured, schedule report, revisions (3.20.10) | autosave, post formats, sticky, excerpts editor depth |
| Media | Media library, variants, alt, crop + search, folders, bulk alt (3.20.10) | attachment detail edit depth, replace-file-keeping-URL |
| Users/roles | Owner login in own DB + users screen (invite, roles, capabilities, profiles, password reset, 3.20.10) | application passwords; author/contributor editorial flow depth |
| Comments | Comment store, moderation queue, spam rules, discussion settings (3.20.10) | threaded public display depth, avatars |
| Menus | Menus screen: locations, nested + custom links, multiple menus (3.20.10) | auto-add-pages depth |
| Widgets | Widget areas + core widgets screen (3.20.10) | block-widget depth |
| Settings | Site settings screens (general/reading/discussion/media/privacy, 3.20.10) + badge/SMTP/domain | — |
| Permalinks | Permalink structure + redirects manager (3.20.10) | — |
| Customizer/global styles | Themes + global styles screen with live preview (colours/fonts/headings/buttons, 3.20.10) | spacing scale, per-block-type styles, font library |
| Builder | Palette, drag, CSS panel per device, navigator + copy/paste, nested element selection/styling, per-side spacing, background image + flex/grid controls, per-device visibility, patterns library + synced blocks (3.20.10) | query loop block, template editing, inline canvas editing, drag between containers |
| Plugins/extensions | Extensions registry, install behind gate, settings | update flow UI, more extension points (hooks), shortcode equivalent |
| Shop | Full shop (products, orders, coupons, tax, shipping) | — ahead of benchmark core (it has no shop) |
| Forms | Form inbox + form builder depth: field types, conditional, multi-step, spam scoring (3.20.10) | form payments |
| SEO | Proof/SEO checks + SEO screen: titles/meta templates, OG, sitemap, robots, schema (3.20.10) | — |
| Booking | Booking: services, availability, calendar, confirmations, no card data (3.20.10) | automatic reminders (owner endpoint), payments |
| REST/API | MCP tools, live-data API, content REST API model + scoped keys + docs (3.20.10) | hosted public endpoint serving (website backend) |
| Import/export | DB export/import + whole-site bundle export/import (3.20.10; database never moves) | migration from other platforms |
| Site health | QA/proof/verify + health screen with honest unknowns (3.20.10) | live SSL/host probing |
| Multisite | 1 website = 1 Studio (deliberate) | network admin — NOT planned; isolation is the product |

## Parity programme — batches, each release QA-gated

- **Batch 1 (3.20.9, shipped with CSS panel):** CSS panel per
  element per device, navigator layers, copy/paste block.
- **Batch 2 (done, shipped 3.20.10):** nested
  element selection + styling (headings, buttons, images inside
  sections — navigator click + canvas click, CSS panel per element
  per device), per-side spacing (padding/margin T/R/B/L, linked
  fields + units), background image controls (URL/media picker,
  size, position, overlay, alt), flex/grid controls (direction,
  justify, align-items, wrap, visual column ratios), per-device
  visibility toggle + navigator eye. New language props:
  PADDINGTOP/RIGHT/BOTTOM/LEFT, DIRECTION, ALIGNITEMS; JUSTIFY/WRAP/
  BGSIZE value sets widened; leaf block form accepts any style prop.
  Tests: tests/builder-batch2.test.ts (emitted CSS per device).
- **Batch 3 (done, shipped 3.20.10):** sections/patterns library (save section, insert
  anywhere, starter packs), synced reusable blocks, global styles
  screen (colours/fonts/headings/buttons), customizer live preview.
- **Batch 4 (done, shipped 3.20.10):** menus screen (locations, nested, custom links),
  widgets screen (footer/sidebar areas + core widgets), settings
  screens (general/reading/discussion/media/privacy), permalinks +
  redirects.
- **Batch 5 (done, shipped 3.20.10):** users & roles screen (invite, roles, capabilities,
  profiles), comments system (form block, moderation queue, spam
  rules, discussion settings).
- **Batch 6 (done, shipped 3.20.10):** posts depth (categories/tags manager, revisions UI,
  featured, schedule report; autosave/excerpts depth still open),
  media depth, import/export content.
- **Batch 7 (done, shipped 3.20.10):** SEO screen, booking block + calendar, form builder
  depth, REST content API + keys, site health screen.
- **Ongoing (honest not-done):** extension points/hooks depth,
  pattern packs/marketplace, theme variations, font library,
  query-loop block, template/template-part editing, inline canvas
  text editing, drag between containers, navigator rename/lock,
  style-only paste, classes manager, transitions/transforms,
  animation timing, position controls, history panel, booking
  reminders/payments, form payments, application passwords,
  autosave/post formats/sticky, live SSL/host health probing,
  migration from other platforms. Multisite: never (isolation is
  the product).

Rules: backend stays Kelik (language source + own database, logins
hashed in the website's database, publish verify-gated, privacy
rule — no central data). Both Studios same release. Screenshot
proof desktop + 390, tests per feature, honest gap list updated
every release. Nothing labelled demo; public copy describes Kelik
features in Kelik's own words only.

## Working flows — how it runs, and the Kelik equivalent design

Studied from the benchmark's own files (wp-settings.php,
class-wp-query.php, template.php, rest-api.php, cron.php,
capabilities.php, media.php). Clean-room: flows understood, Kelik
designs its own.

### 1. Request lifecycle
Benchmark: index.php → wp-blog-header → wp-load (config, DB) →
wp-settings (constants, plugin API, must-use plugins, active
plugins, pluggable functions, theme setup, init, wp_loaded) →
WP::main (parse request, query posts, handle 404) → template-loader
(template hierarchy → theme template renders, hooks fire throughout).
Every page view boots the whole stack and queries the DB.
**Kelik equivalent:** publish-time lifecycle instead of per-request:
source → compile → proof verify → static output. No boot, no DB hit
per visitor; dynamic parts (shop, forms, comments, live data) call
the website's own backend API only. Studio request flow: auth →
role/cap check → build gate (snapshot → apply → compile → restore
on failure) → draft; publish re-verifies before live.

### 2. Hooks / filters
Benchmark: add_action/add_filter registry; core fires 580 actions +
1,643 filters; plugins/theme attach callbacks by priority; filters
transform values through the chain. Power and risk: any plugin can
change anything, order bugs are silent.
**Kelik equivalent:** declared extension points, not arbitrary code:
extensions declare components, settings, data schemas and
permissions in a manifest; Studio/compiler apply them behind the
build gate with hash pinning. Planned hook points (batch 7+):
named, typed, permission-audited events (before-publish,
after-order, form-submitted…) that extensions subscribe to in the
manifest — no eval, no silent mutation, every effect proof-checked.

### 3. Template hierarchy
Benchmark: request type picks template by specificity chain
(single-{type}-{slug} → single-{type} → single → singular → index;
archive/category/tag/author/date/search/404/home/front-page…),
child theme overrides parent, template parts (header/footer) and
block templates (site editor) on top.
**Kelik equivalent:** LAYOUT + SLOT wraps pages; page HEAD/STYLE win
per property. Planned: template assignment per page/post type
(home, archive, single, 404, search) editable in Builder as
templates, parts (header/footer/sidebar) as synced sections —
same specificity idea, compiled statically.

### 4. Query loop
Benchmark: WP_Query builds SQL from query vars (post type, taxonomy,
meta, author, date, search, pagination), pre_get_posts hook mutates,
the_posts filter post-processes, loop tags render each post.
**Kelik equivalent:** BIND/DATATABLE over typed DATA + blog posts
collection; planned Query block in Builder (source: posts/products/
table, filter, sort, limit, pagination) rendered at build time with
live refresh where the backend allows — typed schema instead of
meta soup, so filters are checked at compile time.

### 5. Plugin / theme loading order
Benchmark: must-use plugins → network plugins → active plugins
(alphabetical option order) → pluggable overrides → child theme
functions → parent theme functions → after_setup_theme → init.
Activation hooks create tables/options; deactivation/uninstall
clean up.
**Kelik equivalent:** extensions load from kelik.json manifest list
in declared order; install = gauntlet + permission screen + hash
pin; settings insert components behind build gate; uninstall keeps
data unless owner chooses delete. Themes: layout themes + tokens,
import validated (unsafe refused), apply is a draft until publish.

### 6. Admin AJAX / REST
Benchmark: admin-ajax.php actions (wp_ajax_ / nopriv_), REST API
register_rest_route with permission_callback per route, cookie +
nonce auth for admin, application passwords for external.
**Kelik equivalent:** Studio API routes per screen with session +
CSRF + capability check + audit log (already); planned public
content REST API with per-key scopes (read posts, submit form,
create order) and permission callback equivalent = declared scope
checked server-side, keys hashed in the website's own database.

### 7. Cron
Benchmark: wp-cron pseudo-cron spawned on page views, scheduled
hooks stored in options, recurrence schedules, transients lock.
**Kelik equivalent:** scheduled posts already structural (absent
until date). Planned: Studio scheduler entries (publish, backup,
reminder, abandoned-cart) run by the host cron / backend function,
stored in the website's database, visible in Studio with next-run
and last-result — no visitor-triggered work.

### 8. Rewrite / permalinks
Benchmark: rewrite rules map pretty URLs to query vars, stored in
options, flushed on permalink change, .htaccess/nginx rules,
canonical redirects.
**Kelik equivalent:** page paths are files; planned permalink
setting (post URL pattern) applied at build: generated paths +
redirect map file for old URLs, checked for collisions at compile
time (duplicate path = build error, never a runtime 404 surprise).

### 9. Roles / capabilities check flow
Benchmark: user → roles → capabilities merged; current_user_can()
checked at every screen/action; map_meta_cap translates object
actions (edit_post → edit_others_posts etc.); super admin bypass.
**Kelik equivalent:** owner login + team roles today; planned users
screen with roles (owner, editor, author, shop manager, customer)
and a capability table checked in Studio API per route + per
action, step-up confirmation for risky actions, audit log entries
for every mutation.

### 10. Media upload / thumbnails
Benchmark: upload → attachment post + meta → intermediate sizes
generated (thumbnail/medium/large + theme sizes), image editor
crop/scale, srcset from sizes, media library queries attachments.
**Kelik equivalent:** upload → media library record + responsive
variants (webp/jpg) + manifest, alt required, usage-guarded
delete, in-browser crop (already). Planned: attachment detail
screen (caption, description, focal point), bulk actions, replace
file keeping URL.

### 11. Update system
Benchmark: core/plugin/theme update checks against remote API,
one-click update downloads zip, maintenance mode, DB upgrade
routines, auto-updates with rollback limited.
**Kelik equivalent:** Studio update banner → owner runs
`npm install -g kelik@latest` (or hosted Studio deploys), site data
untouched, version history + rollback for content, extension
updates hash-pinned with permission diff shown before install.
Planned: one-click Studio update where hosting allows, with
pre-update snapshot and automatic restore on failed verify.
