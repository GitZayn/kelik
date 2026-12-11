# Kelik Studio Power Pack (3.13)

Website owners expect four powers from a builder: themes,
posts, media and extensions. Kelik Studio 3.13 adds all four —
plus a menus editor — rebuilt on Kelik's guarantees:

- **Nothing breaks your site.** Every change below is a
  draft until you publish, and publishing still runs the
  full proof check. A change that fails is refused with a
  plain reason and rolled back — your live site is never
  touched by a failed change.
- **Readable by construction.** Themes re-check WCAG AA
  contrast (4.5:1) on your actual content pairs and
  auto-adjust anything too faint, with a note explaining
  what changed.
- **Scheduled means scheduled.** A post dated in the
  future cannot appear in the published site, the RSS
  feed, the sitemap or the live data — the build fails
  if it would (KL3136).
- **Your words are never code.** Post bodies, alt text and
  settings are data. Markup typed into a post shows as
  text, never as HTML.

Open Studio with `kelik studio` (or `kelik editor` inside a
site folder). The new sections sit in the left menu:
**Themes, Posts, Media, Extensions, Menus**.

## Themes

Eight presets ship in 3.13 — Studio Ink, Terracotta Warm,
Forest Craft, Mono Minimal, Sunset Bold, Slate
Professional, Blush Editorial and Midnight Neon (dark).
Each preset is a full design personality: colour palette,
font pairing, corner radius, shadow and spacing rhythm.

- The gallery previews are **your actual site** compiled
  with each theme — not stock thumbnails.
- **Apply theme** rewrites your design tokens, remaps the
  layout's colour roles, merges themed classes
  (sections, cards, CTA bands, post cards…) into your
  styles, and updates layout fonts. Your pages, words and
  photos are untouched.
- Contrast is guaranteed: six pairs (button text on
  brand, body text on background and soft bands,
  secondary text, accent, brand labels) must each reach
  4.5:1. A failing colour is adjusted automatically and
  the note tells you exactly what changed, e.g.
  *"Accent colour #c4902b was adjusted to #946d21 so
  labels and highlights stay readable."* A palette no
  adjustment can save is refused (KL3135) — nothing is
  applied.
- **Customise colours** lets you pick main/accent/
  background/text colours with a live contrast readout
  over the same guarantee.
- Applying is a draft. Preview in Edit, publish when
  happy, and go back any time from Publish → History.

Themes work on any Kelik site. Sites built by the engine
or Create Website use the standard tokens and classes, so
they restyle completely; hand-written sites restyle
through their tokens, layout roles and any classes that
share the standard names.

## Posts (Blog CMS)

Turn the blog on from **Posts**; Studio adds a
"News & tips" page to your menu (rename it in Menus).

- Write with a title, body, cover photo (from the Media
  Library — alt text required), excerpt, categories,
  tags, author, and per-post SEO title/description.
- Body formatting is deliberately small and safe:
  blank-line paragraphs, `##` / `###` headings, `-`
  bullet lists, `>` quotes, ```` ``` ```` code blocks,
  `![alt text](photo.jpg)` images and
  `[link text](page.html)` links. `**bold**` markers are
  accepted and stripped. Anything else is plain text.
- **Draft** posts are private. **Published** posts go
  live on publish. A published post with a future date
  is **Scheduled**: it is held out of every output —
  index, post pages, RSS, sitemap, live data — until its
  date, then appears on the next publish (or immediately
  via live data, below). The guard is structural, not a
  filter: the generated index only ever contains visible
  posts, and the build fails (KL3136) if an unpublished
  post leaks anywhere.
- Generated pages: the blog index (cards with cover,
  date, excerpt), one page per post with previous/next
  links, and an RSS 2.0 feed at `blog.xml`. Post pages
  carry full article SEO: `og:type article`,
  `article:published_time`, canonical + OG image when
  your site URL is set, and schema.org `BlogPosting`
  JSON-LD — all verified by `kelik verify`.
- Posts are typed data (`blog/posts.json`, validated on
  every save: unique slugs, length caps, cover alt
  required — KL3132). With a live backend configured
  (Live-Data, 3.12) the visible posts sync at publish
  and the index refreshes without a rebuild; without
  one, the blog binds a build-time `DATA "posts" LOCAL`
  table. Either way, unpublished posts are never in the
  synced rows.

## Media Library

- **Upload** photos (JPG, PNG, WebP, GIF; 8 MB max).
  Every upload is sniffed by content, not filename:
  SVG and disguised/polyglot files are rejected, and
  accepted photos are re-encoded with metadata stripped
  (KL3133). Give each photo alt text at upload — a
  photo without alt text is flagged, and using one
  fails the build until the alt is written (KL3014).
- Uploads immediately get phone/tablet/desktop sizes
  (480/960/1440, WebP + JPG) merged into
  `kelik-assets.json`, so published pages carry
  `srcset`/`sizes`/`width`/`height` automatically —
  no separate `kelik assets` step.
- **Crop / resize** works in the browser (canvas — no
  server round-trip for the editing itself): drag a
  crop, set a max width, apply. The photo keeps its
  path; sizes regenerate.
- **Replace** swaps the file behind the same path.
  **Delete** first lists everywhere the photo is used
  (pages, layouts, components, posts) and refuses while
  it is in use, unless you force it.
- **Pick from library** appears wherever a photo is
  chosen: the Edit inspector, the Create Website photo
  steps, and blog covers. Photos staged during site
  creation are registered into the library with sizes
  and alt text automatically.

## Extensions

Extensions are installable building blocks from the Kelik
component registry — navbars, heroes, pricing tables,
reviews, galleries, FAQs, contact forms, consent banners
and more, grouped by category.

- **Install** adds the component to your site and runs
  the full build gate. If anything fails verification,
  the install is rolled back and you see the plain
  reason (KL3134) — an extension can never break your
  site or bypass the proof check.
- **Add to page** inserts the block at the end of a
  page's main content as a draft; rearrange it in Edit.
- **Settings**: components declare settings (headings,
  choices, toggles…) in their extension manifest.
  Changing a setting rewrites every use of the component
  and re-runs the gate.
- **Uninstall** is refused while a page still uses the
  component; force-uninstall removes those blocks too.
- Installed extensions show their version. `minKelik`
  in the manifest keeps newer components off older
  compilers with a clear message.

### Extension manifest format

The registry index (`registry/index.json`) is the
manifest. Each component entry may carry an `extension`
block — this is the contract future third-party
extensions will use:

```json
{
  "name": "faq",
  "version": "1.0.0",
  "description": "Frequently asked questions accordion…",
  "file": "faq.kelik",
  "props": [
    { "name": "heading", "type": "string", "required": false, "default": "Frequently asked questions" },
    { "name": "multi", "type": "boolean", "required": false, "default": "false" }
  ],
  "extension": {
    "category": "Sections",
    "minKelik": "3.8",
    "settings": [
      { "prop": "heading", "label": "Heading", "kind": "TEXT" },
      { "prop": "multi", "label": "Allow several open", "kind": "BOOLEAN" }
    ]
  }
}
```

Rules enforced by `validateRegistryIndex`:

- every setting must name a real prop of the component;
- `kind` is `TEXT`, `NUMBER`, `BOOLEAN` or `CHOICE`
  (CHOICE requires a non-empty `choices` list);
- `minKelik` must be a `major.minor` version;
- the component source itself must parse as a Kelik
  COMPONENT whose name matches the manifest.

3.13 ships first-party registry installs only. The
manifest is versioned with the registry so third-party
registries (https index URLs, validated before install —
see docs/REGISTRY.md) can publish extensions against the
same contract later.

## Menus

Reorder pages with ↑/↓, rename menu labels, and hide a
page from the menu (it still builds). This edits the
same `pages` list the layout's `PAGES` expands from, and
the save runs the build gate — a change that would break
a link is refused with the reason. Blog pages are managed
by the blog and do not appear here.

## Security notes

- All five sections sit behind the existing Studio
  guarantees: session + CSRF + origin checks on every
  mutation, MFA, step-up confirmation for publish and
  rollback, audit logging (docs/EDITOR-SECURITY.md).
- Every mutation follows snapshot → apply → full build →
  restore-on-failure. There is no path that writes a
  broken site.
- Uploads never store raw bytes: sniff, re-encode,
  strip metadata, random filename. If the image engine
  is unavailable, uploads are refused rather than stored
  unprocessed.
- Blog live sync uses server-side credentials from the
  environment only (`KELIK_GITHUB_TOKEN`,
  `KELIK_SUPABASE_SERVICE_KEY`); a missing credential
  downgrades to a plain warning — the static publish
  still succeeds and the snapshot stays correct.
- Extensions are Kelik components, not arbitrary code:
  they compile through the same parser, semantic checks
  and proof as hand-written source. (Compiler plugins —
  arbitrary JS — remain a separate, local-trust feature;
  see docs/AGENTS.md.)

## Known limits (3.13)

- A scheduled post appears at its date on the next
  publish; with live data it appears when the next
  publish syncs rows after the date. There is no
  background scheduler — nothing runs while Studio is
  closed.
- Blog bodies support the small formatting set above;
  inline links render as their own line (Kelik
  paragraphs hold text, not inline links).
- Theme font pairings use system font stacks (no web
  font downloads), keeping the zero-request guarantee.
- Extension settings edit component props only;
  free-form per-instance content is edited in Edit.
- Menus manage the primary page list; header/footer
  assignment beyond the layout's `PAGES` is a layout
  edit, not a menu setting.

## Database Choice (3.14)

Studio's **Database** section picks where the site's data
lives: GitHub, Supabase, MySQL, Postgres or Local. MySQL and
Postgres use the 5-minute database setup — Database name,
Username, Password, Database host (localhost), Table prefix
(kelik_) — then Test connection, Preview tables, and one
**Run the installation** button that creates prefixed tables
from the typed DATA schemas and seeds them with current
content. Installs are additive only; every SQL value is a
bound parameter; credentials stay server-side
(`.kelik-editor/database.json`, owner-only, or `KELIK_DB_*`
env on the live API) and never reach `kelik.json` (KL3140),
published files or proof records. Publishing pushes rows to
the chosen backend; the Health panel shows connection, row
counts, storage and last sync; switching backends copies
rows with count+hash verification and leaves the old
database untouched on any mismatch (KL3144). Full guide:
docs/DATABASES.md; SPEC §13.18.
