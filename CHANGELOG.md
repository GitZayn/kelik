# Changelog

All notable changes to Kelik are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
The language spec version (`// kelik: X.Y`) is tracked separately in
[docs/SPEC.md](docs/SPEC.md) §12.

## [3.3.0] - 2026-12-10

Kelik Data release (language spec 3.3): GitHub-as-Database. A page
can carry a real database with no server — records live as JSON in
a GitHub repository and the compiled page is the client. Additive:
pages without `DATA` compile byte-identically apart from proof
version fields.

### Added

- **Language:** `ACCOUNT` (`LOGIN "github"`), `DATA "table"
  GITHUB "owner/repo"` with `FIELD "name" TYPE [PRIVATE]
  [REQUIRED]` lines, `DATATABLE` (TITLE, EDITABLE) and `DATAFORM`
  (TITLE, SUBMIT, BUTTON) views. Storage: `schema.json` +
  `data/<table>.json` in the repo, Contents API with SHA
  optimistic concurrency and bounded merge-retry.
- **Compiler-enforced encryption:** `PRIVATE` fields are AES-GCM
  encrypted in the browser (PBKDF2, 210k iterations, key from the
  sign-in password). PRIVATE + public repository fails the build
  (KL3033; `kelik.json` visibility wins over the source `REPO`
  prop, runtime re-checks). A token in source is KL3030; writes
  require `ACCOUNT` (KL3034). New diagnostics KL3030–KL3037, all
  with machine fixes where a source edit can repair them.
- **Moderation:** `SUBMIT "pr"` opens a branch + Pull Request per
  submission; PRIVATE values seal automatically on the owner's
  next sign-in. Offline reads use a local cache with an honest
  banner. All record text renders via `textContent`.
- **CLI:** `kelik db create|migrate|status` (token from
  `KELIK_GITHUB_TOKEN` or a masked prompt; never written to disk).
  `kelik.json` gains a `data` connection field (no secrets).
- **Proof:** `data` claims (per-table schema SHA-256, PRIVATE
  count, submit mode); `kelik verify` recomputes them as
  `data-schema` / `data-encryption`. Canvas renders data panels
  as DOM overlays over reserved layout space; Reader view hides
  them and the mirror carries the static text. `window.KelikData`
  exposes the runtime API. EXPLAIN gains a Data section + check.
- 31 new tests (442 total): parsing, enforcement + fix repair,
  both-target compile/verify, determinism, encryption round-trip,
  SHA-conflict merge, PR construction, CLI db against a mock
  GitHub API.

## [3.2.0] - 2026-12-10

Native-scroll canvas release (language spec 3.2). Fixes the phone
scroll and icon problems reported on the live canvas sites: the
canvas no longer fakes scrolling. No new commands or diagnostics;
every 3.1 program compiles unchanged.

### Changed

- **Native document scroll.** The canvas is fixed to the viewport;
  the engine publishes the content height as the page scroll height
  (`body::after` spacer via `--kh`), so wheel, touch with momentum,
  scrollbar and keyboard scroll are the browser's own. Scroll redraws
  draw only the visible slice (off-viewport items culled), coalesced
  with `requestAnimationFrame`. `overflow-anchor:none` prevents
  scroll jumps when images load.
- **Overlay canvas for sticky chrome.** Sticky headers and the
  CALLBAR render on a separate fixed overlay canvas (`#zo`) that
  redraws only on its own state changes; scrolling costs the browser
  compositing plus one culled slice redraw. The overlay fills the
  header/callbar strips with the page background first, so scrolled
  content no longer bleeds through translucent header bands.
- **Touch:** `touch-action: pan-y` (native vertical scroll, no
  `touchmove` hijack). Carousel drags use Pointer Events with an
  8px direction lock — horizontal captures and drags the slides
  (neighbours pre-drawn under a clip, 40px release threshold,
  auto-advance pauses 9s after a manual swipe); vertical releases
  to scroll. Taps are suppressed when the pointer moved >10px or
  the page scrolled since pointer-down.
- **Sharpness:** backing-store DPR capped at 3 and re-read on
  resize; SVG images supersampled through a 512px blob rewrite
  (layout keeps natural size) so WebKit phones render icons sharp.
- **Fixed-height boxes** centre content that fits their `HEIGHT`
  instead of growing past it (icon chips were rendering 52×66 with
  dead space; they are 52×52 with the icon centred).
- Reader view preserves the canvas scroll position across toggles
  and its button shrinks on small screens.
- `window.__kelik.stats()` reports draw counts (draws, scrollDraws,
  mainItems, overlayItems, contentH, hdrH) for scroll verification.
- Plain canvas page: 17,889 bytes (3.1: 17,070) — new runtime code
  is feature-gated so the 20KB budget contract still holds.

## [3.1.0] - 2026-12-10

Mobile parity + renderer quality release (language spec 3.1).
Phones are first-class: the same blocks rearrange under 760px on
both targets. No 3.0 program becomes an error; new constructs are
opt-in (ACCENT, CALLBAR, CODE chrome, INLINE).

### Added

- **Mobile navigation.** A `HEADER` holding a `NAV` collapses to a
  hamburger button under 760px (canvas tap-toggle panel; HTML
  checkbox pattern, no JavaScript). Header pill CTAs stay reachable
  inside the open panel; the brand shrinks/wraps instead of
  clipping; Escape closes open menus; the mirror and Reader view
  expose the same links.
- **`ACCENT` heading segments.** Block-form headings
  (`H1` / `TEXT "..."` / `ACCENT "DRIVE." "#0b4fc0"` / `END`)
  colour part of a heading on both targets. The plain `TEXT`
  remains the mirror/proof/accessibility string. Invalid segments
  report **KL3028** with a machine-applicable fix.
- **`CALLBAR`.** A mobile-only bottom-fixed Call/WhatsApp bar
  (2–4 LINK/BUTTON children, direct BODY child) on both targets;
  misuse warns **KL3029**. The mirror renders it as a
  "Quick contact" nav landmark.
- **Collapsible SIDEBAR.** Under 760px the sidebar becomes a
  "Chapters" toggle bar, collapsed by default, instead of a link
  dump pushing the article down. Standalone NAV bands flow as
  wrapping chips on mobile.
- **CODE window chrome.** Block-form `CODE` with `TITLE` and
  `HIGHLIGHT TRUE` renders a title bar and syntax-colours Kelik
  keywords, strings, comments and numbers (theme-aware on dark
  code backgrounds). Plain `CODE` is unchanged.
- **`INLINE` links/buttons + chip flow.** Runs of pill links or
  `INLINE TRUE` links/buttons flow into wrapping rows instead of
  stacking one per line. `COLUMNS` with fixed-width children flows
  like badges (shrinking pairs to fit two per row); four plain
  children become a 2×2 grid on mobile.
- **Equal-height columns.** Card bands that start at a column top
  stretch to the row height on canvas (HTML grid already did).
  Nested columns get tighter band padding (16px) for a consistent
  spacing rhythm; band padding is uniform (24px), cards 20px.
- **CODE wrapping.** Canvas CODE wraps long lines (continuation
  indented); HTML already scrolled. No clipped code text at 390px.
- **Hero overlay anchoring.** A negative-MARGINTOP card over a
  cover image is anchored so its bottom sits 16px above the
  image's visual bottom at any width (no empty gap below the
  card); cover images cap at 1.2× their width on mobile.
- **Reader-view button** now lives bottom-right with a shadow on
  all widths (above the CALLBAR on mobile) instead of overlapping
  the header brand.
- **Tap targets** for pills/buttons are at least 48px tall;
  table headers get button-colour contrast and zebra rows work
  on dark themes; heading scale retuned (H1 2.35×, H2 1.75×,
  H3 1.3× base).
- New tutorial chapter "Kelik Mobile" and `examples/mobile.kelik`.

### Changed

- More canvas runtime chunks are feature-gated (box layout, chip
  flow, video, quote, code highlighting): the plain canvas page
  shrank from 18,647 B to 17,070 B despite the new features.
- `examples/budget.kelik` budget raised 20 KB → 26 KB (the 3.1
  runtime carries the mobile menu and Reader chrome).

## [3.0.0] - 2026-12-10

Layout parity release (language spec 3.0, **breaking** per §12):
Kelik pages can now match real-world designs — full-bleed bands, a
configurable content column, multi-column card grids, carousels,
sticky headers, photo heroes and per-component styling — on both
targets. The breaking change is a rendering default (bands bleed;
the HTML column defaults to 860px); no 2.x program becomes an
error, and KL3016/`kelik migrate` name the remedies.

### Added

- **Full-bleed bands.** A page-flow `HEADER`/`SECTION`/`FOOTER`
  with `BACKGROUND` or `BACKGROUNDIMAGE` spans the full viewport
  width with content in the centred column (canvas band rect
  `x=0, w=viewport`; HTML band element + inner `.wrap`). `MAIN` is
  transparent for band flow; bands nested in a `DIV`, a `COLUMNS`
  column or the sidebar main column render as inset boxes — the
  documented way to keep the pre-3.0 look.
- **`COLUMNS`.** 2–4 `DIV`/`SECTION` children in equal widths with
  a `GAP` gutter (default 24px) at ≥760px, stacked below; row
  height is the tallest column. Mirror, focus and edit order follow
  column order. Wrong counts/children warn KL3025 and still render.
- **`CAROUSEL` + `SLIDE`.** Slides (`SOURCE`/`ALT`/`CAPTION`, with
  `"Name — rest"` caption titles), prev/next arrows, dots,
  five-second auto-advance pausing on hover/focus, keyboard arrows
  when focused, uniform cover `HEIGHT`, `VISIBLE "1"`–`"4"` slides
  per view. HTML uses a scroll-snap track + a small runtime counted
  in parts/budget; the mirror lists slide alts/captions in order.
- **Container instance props.** Leading style lines inside a
  container style that one instance, overriding its element rule —
  distinct hero/card/CTA sections without classes.
- **Content width.** Page-level `STYLE WIDTH` (px, 480–1600,
  default 860) drives the canvas column, HTML `.wrap` and the
  sidebar main column. Out-of-range values are KL3026 with a fix.
- **Component styling.** `PADDING` (1–4 lengths), `MARGIN`/
  `MARGINTOP`/`MARGINBOTTOM`, `RADIUS`, `BORDER`, `SHADOW` presets
  (`"none"`/`"card"`/`"soft"`), `ALIGN`/`SIZE`/`LETTERSPACING`/
  `TRANSFORM` text contexts, heading margins, responsive heading
  scaling below 760px, `linear-gradient(...)` backgrounds, and
  `HEADER STICKY "true"` (canvas pins band + hit regions; HTML
  `position:sticky`).
- **Hero pattern.** `BACKGROUNDIMAGE` + `OVERLAY` (colour with
  alpha, or `"dark"`/`"light"`) + `BGALT`; children render over the
  cover image. Missing `BGALT` warns KL3027.
- **Image sizing.** `IMAGE RADIUS` (rounded corners both targets),
  `HEIGHT` cover semantics with `POSITION "top"|"center"|"bottom"`,
  aspect-preserving default within the column; invalid sizes are
  KL3026. The caption pattern (IMAGE then TEXT) is documented.
- **Buttons and pill links.** `BUTTON VARIANT "outline"|"pill"`,
  `BACKGROUND`/`COLOR`/`WIDTH` props (`WIDTH "full"` stretches);
  `LINK` with `BACKGROUND` renders as a pill call to action for
  `tel:`/`https:` actions.
- **Diagnostics KL3025–KL3027** (layout placement, invalid sizes
  with fixes, hero without `BGALT`), plus `kelik migrate` layout
  notes and KL3016 2.x→3.0 guidance. Proof verification counts
  carousel slides and hero backgrounds as images, and proof text
  tokens ignore `aria-hidden` control glyphs.
- **`examples/layout.kelik`** — sticky header, photo hero,
  three-column cards, carousel, rounded cover image, `WIDTH
  "1100px"`; screenshots in `docs/screenshots/layout-*.png`.

### Changed

- **Visual breaking change:** background bands bleed (see above);
  the HTML content column defaults to 860px (was 1100px). Golden
  hashes were recaptured at 3.0 for this documented reason.
  Example `// kelik:` headers moved to 3.0 so the examples compile
  warning-free (content unchanged).
- Canvas runtime chunks (columns, carousel, sticky, hero
  backgrounds, pill links, gradients, box styling) are
  feature-gated: plain canvas is 18,913 B (was 16,655 B), plain
  HTML 1,484 B (was 1,409 B); tutorial canvas 32,711 B (was
  27,576 B), tutorial HTML 6,086 B (was 5,743 B).
- `grammar.json` + TextMate grammar regenerated (spec 3.0, 32
  commands, 46 properties).

### Fixed

- WH acceptance-parity fixes found by rebuilding a real site:
  canvas letter-spacing no longer leaks between text runs (nav
  measurement was corrupted by a letterspaced tagline); canvas nav
  links are no longer underlined; a leading header logo no longer
  pushes the brand heading below it; carousel slides centre-crop
  like the HTML target; canvas form fields follow the page theme,
  clip their text and widen to 560px; HTML cover images and
  first-view carousel slides load eagerly with synchronous decode
  (lazy heuristics left hero photos unpainted) and render as
  blocks; a negative `MARGINTOP` overlap is positioned in HTML so
  its background paints above the overlapped photo.

### Notes

- 387 tests passing (was 360): `tests/layout.test.ts` (26 tests —
  grammar/semantic KL3025–KL3027, HTML grid/band/carousel/sticky/
  cover assertions, canvas scene + vm runtime geometry at 1300px
  and 420px, focus/edit order, proof verification and determinism).
  Version-assertion tests updated 2.3 → 3.0; the 2.x KL3016
  full-bleed warning is covered.
- Known limits: columns are equal-width only; no hamburger/mobile
  call-bar construct (nav wraps); headings are single-colour (no
  inline accent spans); canvas text uses system font metrics
  (Arial Narrow falls back to Arial/system-ui); backdrop blur and
  text-stroke outlines are not expressible. The WH Driving School
  acceptance rebuild (`~/workspace/wh-driving-kelik`) records the
  remaining visual differences honestly.

## [2.3.0] - 2026-12-10

Voice authoring release (language spec 2.3, **additive** per §12):
Kelik can now be authored by speaking commands. A deterministic,
rule-based transcript parser turns spoken-style commands into
Kelik source — no LLM, no network, works offline. No commands,
properties or `KL####` diagnostic codes are added (`grammar.json`
changes only in `specVersion`); no existing program changes
meaning and compiled output is unchanged apart from proof version
fields.

### Added

- **`kelik voice`.** `kelik voice --transcript <file|->` (or a
  positional transcript file) reads a spoken-style command
  transcript — one command per line or sentence-separated,
  case-insensitive, punctuation-tolerant — and writes Kelik
  source (`<title-slug>.kelik`, `-o` to choose, `--stdout` to
  print). The generated source is checked internally and the
  result reported. Exit codes: 0 = every command understood and
  the source checks clean; 1 = partial success (skipped lines
  reported with reasons and the closest understood command,
  source still written) or the generated source failed check;
  2 = usage error. `kelik voice --help` lists every command.
- **Spoken grammar.** Page creation + description; headings (H1
  first, then H2; "big" = H1, "small" = H3); paragraphs; buttons
  ("dark button" → `VARIANT "dark"`); links in both word orders
  with spoken URLs ("example dot com slash menu") under the URL
  allowlist; lists (consecutive items group; "items a, b and c"
  adds a whole list); images with **required** alt text (missing
  alt is a helpful skip, never a silent `KL3014` page); contact
  forms (name/email/message + submit) and inferred-type form
  fields with unique `INPUT NAME`s; sections; tables with rows;
  style commands (heading/button/link/paragraph/text colours and
  background — colour names map to documented CSS hex values,
  literal hex accepted, button text colour chosen for contrast);
  `use the canvas` → `TARGET`; `set a budget of 20 KB` → `BUDGET`
  (digits, English words, Zarvik numbers).
- **Zarvik aliases.** `keli page …` (create verb), `zena`
  (name), `bera` (book), `miri` (speak — command introducer),
  `lumi` (go — links), `vidi` (see — images) and Zarvik number
  words in budgets. Every alias is a real Guide v1.0 word with
  its guide meaning cited in docs/VOICE.md (including the honest
  note that the guide lists *keli* = "to learn" while Kelik's
  name/voice verb uses the project's "create/build" sense —
  reconciliation is a Guide v1.1 decision). English stays
  primary; no words were invented.
- **`voiceToKelik(transcript, options?)` API** returning
  `{ source, diagnostics, skipped: [{ line, text, reason,
  suggestion? }], ok, partial, commands, title }`. Voice
  diagnostics use `KV####` codes (`KV1001` unknown command,
  `KV1002` missing/invalid detail, `KV1003` default-title note)
  with transcript spans; `KL####` diagnostics from checking the
  generated source follow. Deterministic; never throws.
- **docs/VOICE.md** — the three authoring paths, documented
  honestly: (1) command transcripts (this release), (2) real
  microphone listening in Kelik Studio via the Web Speech API
  (integration contract: final-results-only transcripts,
  `voiceToKelik()` / `kelik voice --transcript - --json` entry
  points, error JSON shape, browser availability + typing
  fallback — Studio itself is not built yet), (3) free-form
  intent ("make a website for my bakery…") as the AI-agent path
  with a worked intent → Kelik → check example. The parser does
  not understand descriptions; agents do.
- **Example:** `examples/voice-demo.txt` (16-command transcript)
  and the exact `examples/voice-demo.kelik` it generates
  (checks clean; compiles to 3,748 bytes inside its 20KB
  budget).

### Notes

- 360 tests passing (was 323): `tests/voice.test.ts` (37 tests —
  transcript fixtures for title/headings/list grouping/form
  shape/style colours/TARGET/BUDGET, generated source passes
  check for every fixture, unknown-command suggestion quality,
  partial success, Zarvik alias fixture, stdin mode, `--json`
  shape, API shape). Version-assertion tests updated 2.2 → 2.3.

## [2.2.0] - 2026-12-10

EXPLAIN + i18n release (language spec 2.2, **additive** per §12):
the compiler can now describe a page in plain English and speak
diagnostics in more than one language. No commands, properties or
diagnostic codes are added (`grammar.json` changes only in
`specVersion`); no existing program changes meaning and compiled
output is unchanged apart from proof version fields.

### Added

- **EXPLAIN mode.** `kelik explain page.kelik` prints a
  plain-English walkthrough: page summary (title, description or
  "no description — add one for Google", target + why, budget
  status or both targets' sizes, reading time), one sentence per
  top-level block, the H1→H2→H3 outline, forms inventory (fields
  with type/required, submit label), links inventory (internal vs
  external, duplicates and empty-text links flagged), style
  summary with WCAG contrast ratios (the proof record's pairs),
  accessibility/SEO checks, and diagnostics with "what to do"
  guidance. Suggestions (≤5) come only from checks that actually
  failed — missing DESCRIPTION, heading skip, a measured
  low-contrast pair, thin budget headroom, missing ALT/WIDTH,
  empty link text, an unrequired email field, canvas on an
  SEO-critical-looking page — each with the Kelik snippet that
  fixes it; a clean page gets "No suggestions — this page passes
  all checks". Explain is best-effort: a file with compile errors
  still gets a walkthrough of the recovered AST (exit 0 when a
  PAGE could be read). Try it:
  `kelik explain examples/zee-developers.kelik`.
- **`kelik explain --json`** — the same report as structured JSON
  (schema in SPEC §13.2: `file, title, description, target,
  targetSource, sizes, budget, outline, blocks, stats, forms,
  links, images, style, checks, suggestions, diagnostics, lang`),
  deterministically ordered. API: `explain()` +
  `renderExplainText()`.
- **i18n mechanism.** Message catalogs in `src/i18n/` keyed by
  stable IDs (diagnostic codes KL#### + `explain.*` strings).
  English is complete; Urdu (`ur`) is a stub locale (explain
  headings + KL1001/KL2002/KL3002/KL3009/KL3014/KL3022) proving
  the mechanism — Kelik is a world project, English first.
  `--lang <code>` on `check`/`compile`/`explain` (API:
  `compile(source, { lang })`); unknown codes are usage errors
  listing the available languages. Untranslated keys fall back to
  English, marked additively in JSON (`lang` + `fallback`);
  English JSON is unchanged in shape. Diagnostic templates keep
  the instance detail via `{message}`, and codes/spans/fixes are
  never localised.

### Notes

- The budget fixed-point test now searches on the canvas target:
  under 2.2.0 this page's html output has no exact
  bytes-equals-budget fixed point (at exactly 1,414 B the gzip
  fixed point needs convergence padding → 1,436 B; at 1,436 B it
  needs none → 1,414 B). Boundary semantics (bytes ≤ limit
  passes, over fails KL3022) are asserted on both targets.
- 323 tests passing (was 284): `tests/explain.test.ts` (walkthrough
  facts, suggestion triggers incl. heading skip / low contrast /
  budget headroom, clean-page silence, JSON schema + determinism,
  broken-file walkthroughs, CLI) and `tests/i18n.test.ts`
  (catalog completeness, Urdu localisation with detail preserved,
  fallback marking, `--lang` on all three commands, unknown-lang
  usage errors).

## [2.1.0] - 2026-12-10

Click-to-Edit release (language spec 2.1, **additive** per §12):
compiled canvas pages can be edited in the browser and saved back
as `.kelik` source through an exact source-span round-trip. No
existing program changes meaning; non-edit output is byte-identical
to 2.0 apart from proof version fields (golden-tested).

### Added

- **Click-to-Edit mode.** `kelik compile page.kelik --edit` (or
  `HEAD EDIT TRUE`, or `compile(source, { edit: true })`) emits an
  editable canvas page — default name `page.edit.html`. The page
  embeds its original source and a span map (box id → string-
  literal span + text) for every text-bearing element (H1–H3, P,
  TEXT, ITEM, CODE, CELL, LINK/BUTTON text, sidebar links).
  Clicking text opens an inline editor over the canvas region
  (Enter/blur commits, Esc cancels); a commit replaces exactly
  one string literal in the embedded source (proper `\"`/`\\`/`\n`
  escaping), shifts later spans, re-runs layout and redraws. A
  fixed toolbar offers **Save .kelik** (download updated source),
  **Copy source**, **Reset**, and a dirty indicator. Editing is
  text-only in v1 (no adding/removing blocks — stated in the
  toolbar tooltip and SPEC §7.1.9). Tab traverses interactive
  regions and editable text interleaved in reading order (the
  Milestone 0 focus order is preserved); Enter/Space on focused
  text opens its editor. `#edit=<boxid>` opens a box's editor on
  load. Try it: `kelik compile examples/edit-demo.kelik --edit`.
- **Edit mode selects the canvas target** (editing is a canvas
  feature): it overrides `TARGET "html"` / `--target html`, with
  a printed note (API: `editNote`). `kelik check --edit` measures
  budgets against the edit output; `kelik build` writes
  `<name>.edit.html` for EDIT TRUE pages.
- **`HEAD EDIT`** (boolean, spec 2.1) in the grammar tables,
  `grammar.json`, and the VS Code TextMate grammar. A string value
  is KL3010. AST nodes gain `textSpan` (leaf/inline-button
  literals) and props gain `valueSpan`.
- **API:** `CompileResult.edit` / `editNote` / `editSpans`;
  `applySpanEdit`, `escapeKelikString`, `unescapeKelikLiteral`,
  `shiftSpansAfterEdit`, `pageEditEnabled`, `buildSceneWithEdit`
  (the emitted runtime's span helpers are the same module's
  `EDIT_JS_HELPERS`, test-asserted identical in behaviour).
- **Example + screenshot:** `examples/edit-demo.kelik` (a bakery
  page built for editing) and `docs/screenshots/edit-mode.png`.

### Notes

- Edit pages carry a valid proof: `kelik verify` passes on the
  unedited edit page. After in-browser edits the proof no longer
  matches (by design) — recompile the saved `.kelik` source. The
  mirror/Reader view likewise show pre-edit text until then.
- Budgets apply to edit output with the edit runtime counted as
  the `edit-runtime` part: 9,237 B on the plain page (edit JS +
  toolbar + embedded source/span map; grows with source size),
  13,985 B on `edit-demo` (35,593 B total). KL3022 names it.
- 284 tests passing (was 264): `tests/edit-mode.test.ts` covers
  span mapping for every element kind, simulated round-trip edits
  (check-clean, recompiles with new text), escaping, sequential
  span shifting, EDIT TRUE / `--edit` target selection, proof
  verification, budget accounting, CLI naming/notes, and 2.0
  golden hashes proving non-edit output is unchanged. The edit
  runtime was also driven end-to-end in headless Chromium (open,
  edit with quotes, cell edit after span shift, Esc, Reset,
  Tab+Enter, save → recompile → verify).

## [2.0.0] - 2026-12-10

External-review release (language spec 2.0, **breaking**): the
default output target is now `html`, canvas accessibility is
upgraded, positioning is honest about SEO, and the editor/npm/
showcase groundwork lands. 1.x programs still compile; see
"Changed" for the one behavioural break and its remedy.

### Changed (breaking)

- **Default target: `canvas` → `html`.** A compile with no
  `--target` flag and no page target now emits semantic HTML/CSS.
  Target selection order: `--target` flag / `kelik.json` `"target"`
  > `HEAD TARGET` > `html`. Remedy for 1.x canvas pages: add
  `TARGET "canvas"` to `HEAD`. Compiling a 1.x file warns KL3016
  naming the change; `kelik migrate` reports it per file.
  `generate(ast)` and `runBench` defaults follow the same rule;
  `kelik.json` `"target"` is now optional (unset = page TARGET,
  then html) instead of defaulting to canvas.
- **SEO positioning.** Docs now claim *indexability* for canvas
  pages (mirror text identical to visible content, machine-
  verifiable via the proof record — explicitly not a Google
  guarantee) and no longer imply ranking equivalence with HTML.
  The HTML target is recommended for SEO-critical pages; ranking
  equivalence is under measurement via `examples/seo-test/`.
- Canvas element role `img` → `application` (it is interactive).

### Added

- **`HEAD TARGET`** (`"html"` | `"canvas"`, case-insensitive) pins a
  page's output target in source. Invalid values are **KL3024**
  with a machine-applicable fix; boolean values are KL3010.
  `grammar.json` gains the TARGET prop, `defaultTarget`, and the
  KL3024 code entry. API: `pageTarget()`, `resolveTarget()`.
- **Canvas Reader view:** a built-in toggle button swaps the canvas
  for the semantic mirror rendered visibly (text selection,
  find-in-page, screen-reader parity) and back — single content
  source, canvas target only (2,332 B, reported as the `reader`
  byte part). `#reader` opens in Reader view; `#focus=N`
  pre-focuses a focus region.
- **Canvas keyboard focus order:** interactive scene nodes carry a
  compile-time focus-order index in reading order; the runtime
  sorts hit regions by it. Tab/Shift+Tab traverse links, buttons,
  inputs and videos in reading order with a multi-ring drawn
  outline; Enter/Space activate; Tab past either end reaches the
  Reader view button. API: `buildScene()`, `focusOrder()`.
- **Mirror landmarks:** header/nav/main/footer/aside structure
  (loose content wrapped in `<main>`), `aria-current` on the active
  link, real `<button>`s and labelled `<input>`s in a `<form>`.
- **VS Code extension** (`editors/vscode/`): TextMate grammar
  generated from `grammar.json` (`scripts/gen-textmate.mjs`),
  snippets, and diagnostics via `kelik check --json`
  (`kelik.cliPath` setting).
- **Showcase:** `examples/showcase-driving-school/` — a four-page
  driving-school site in Kelik plus the same site hand-written in
  HTML/CSS/JS, with measured comparison in `docs/SHOWCASE.md`
  (474 vs 480 source lines; Kelik first page 4,096 B single-file
  vs 7,258 B three-file first visit; 3 KL3004 diagnostics caught
  and fixed during authoring).
- **SEO test assets:** `examples/seo-test/` — identical-content
  canvas/HTML pages with a Search Console indexability protocol.
- **npm release prep:** package metadata, `files` whitelist,
  LICENSE, `RELEASE.md` checklist. `npm pack` verified (175.8 kB
  tarball, 73 files); packed CLI smoke-tested. Not yet published.

### Notes

- Plain-page sizes: HTML 1,409 B (unchanged apart from proof
  version fields); canvas 13,599 B → 16,675 B (Reader view 2,332 B
  + landmark mirror + focus handling, all reported in `parts`).
- 264 tests passing (was 228): target selection, focus order,
  Reader view, showcase, SEO-pair equivalence, VS Code grammar
  coverage.
- **Site recompile note:** existing canvas sites (e.g. the Kelik
  tutorial site sources) must declare `TARGET "canvas"` in each
  page's `HEAD` to keep their canvas rendering under 2.0.

## [1.2.0] - 2026-12-10

Budget-contract release (language spec 1.2, additive over 1.1):
pages can promise a maximum weight, every output carries a
machine-verifiable proof record, and `kelik verify` checks it.
1.1 programs compile unchanged; their output gains the proof
record (~1.1 KB, measured and reported).

### Added

- **`HEAD BUDGET`** (string, e.g. `"20KB"`): a page-weight
  contract enforced per target. Decimal units (1KB = 1000 bytes;
  `KiB`/`MiB` binary, bare numbers are bytes). Over budget fails
  compilation with **KL3022** (actual bytes, budget, overage and
  the largest contributors — runtime/scene/mirror/CSS/body/proof/
  shell); within 10% warns **KL3023**. Malformed budgets are
  **KL3021** with a fix. `"budget"` in `kelik.json` sets a project
  default that a page `BUDGET` overrides; `kelik check --target`
  measures either target; `kelik bench` gains a Budget column.
- **Proof records.** Every emitted document embeds the same compact
  JSON in an HTML comment and `<meta name="kelik-proof">`: byte and
  gzip sizes, a deterministic build hash (SHA-256 of the document
  with the proof's volatile fields zeroed — tampering with any
  content byte or proof field breaks it), SHA-256 hashes of the
  normalised visible text and mirror text (equal = anti-cloaking,
  machine-checked), external-request count (distinct http(s)
  image/video URLs), accessibility checks (image ALT coverage,
  heading order, WCAG contrast ratios for the theme's colour
  pairs), budget compliance and badge presence. No timestamps:
  same input, byte-identical proof. `stats.proofBytes` reports the
  cost (1,053 B on the plain page).
- **`kelik verify <file.html> [--json]`**: recomputes every proof
  claim from the file itself — PASS/FAIL per claim, exit 0/1.
  Flipping a content byte fails the build hash; tampering with the
  proof fails its claims. `verifyDocument()` is exported for
  programmatic use.
- **`HEAD BADGE`** (boolean): `TRUE` renders a footer badge
  "Built with Kelik · {size} · verified" linking to the Kelik
  commands page, on both targets (drawn footer link + mirror entry
  on canvas). The badge's size text is a verified claim. Absent or
  `FALSE`, it costs zero bytes.
- `examples/budget.kelik`: budget + badge demo (14,957 B canvas,
  within its 20KB budget; 2,389 B html).
- Compile JSON/stats now include `budget`, `proofBytes`, the full
  `proof` record and per-part byte costs (`parts`).

### Changed

- Language spec version is now 1.2 (`grammar.json` regenerated;
  the printer emits `// kelik: 1.2`). Output sizes grow by the
  proof record: plain page 356 → 1,409 B (html), 12,506 →
  13,599 B (canvas); zee-developers 1,868 → 3,103 B (html),
  13,808 → 15,043 B (canvas). Test-suite byte budgets updated to
  include the proof cost.
- `kelik check` accepts `--target` (it codegens internally to
  measure budgets).

## [1.1.0] - 2026-12-10

Tutorial-layout release (language spec 1.1, additive over 1.0):
everything a W3Schools-style documentation page needs, on both
targets. 1.0 programs compile unchanged; `kelik migrate` reports
them compatible.

### Added

- **`SIDEBAR` container.** Chapter navigation: `H3` group headings
  and `LINK` items as a direct child of `BODY`. Canvas: left column
  (default 250px, `SIDEBAR` style `WIDTH`/`BACKGROUND`) with the
  remaining content flowing right of it at ≥760px viewport width;
  below that it collapses to a wrapping link row on a band. HTML:
  `<aside>` with matching CSS and a 760px media query.
- **`LINK ACTIVE` property** (boolean): marks the current page's
  link — filled highlight in a sidebar, bold elsewhere;
  `class="active"` + `aria-current="page"` on the HTML target and
  in the canvas mirror.
- **`CODE` leaf.** Monospace code box with a left accent border;
  `\n` separates lines; long lines clip on canvas and scroll on
  HTML (`<pre><code>`, fully escaped). Code text is included in
  the canvas mirror as `<pre>`.
- **Real tables.** `TABLE` now takes `ROW` containers of `CELL`
  leaves; the first `ROW` is the header (button-background header
  row, zebra body rows, proportional column widths on canvas;
  `<th>`/`<td>` on HTML). A `TABLE` without `ROW`s keeps the 1.0
  stacked rendering.
- **Header bands.** A `HEADER` with a style `BACKGROUND` renders
  as a full-width band on both targets: logo-scale headings,
  header `COLOR` text, and a following `NAV` right-aligned on the
  heading row when widths fit.
- **Section bands.** A `SECTION` with a style `BACKGROUND` draws a
  padded, rounded background band — note and example boxes.
- **`BUTTON VARIANT`** property: `"primary"` (default) or `"dark"`
  (`#282A35` background, white text) on both targets.
- **KL3020** (warning): misplaced structural command (`CELL`
  outside `ROW`, `ROW` outside `TABLE`, non-`ROW` child of
  `TABLE`, non-`H3`/`LINK` child of `SIDEBAR`, `SIDEBAR` not a
  direct child of `BODY`). Rendering falls back gracefully.
- `examples/tutorial.kelik`: a complete tutorial page exercising
  the new layout (canvas 22.7 KB, HTML 4.1 KB).

### Changed

- Language spec version is now 1.1 (`grammar.json` regenerated;
  the printer emits `// kelik: 1.1`). KL3016 now warns only across
  major versions or when a file targets a newer minor, since minor
  versions are additive.
- The canvas runtime now emits its sidebar/table/code/band layout
  code only when a page uses those features, so pages that do not
  stay near their 1.0 size (plain page 11,666 → 12,507 bytes; the
  tutorial page, which uses everything, is 22,683 bytes). The HTML
  target is byte-identical for pages using none of the new
  features (plain page still 356 bytes).

## [1.0.0] - 2026-12-10

First release of the Kelik language and compiler: a line-oriented
language for building lightweight websites, with AI agents as
first-class users.

Naming note: Kelik takes its name from "keli" — to create, to
build — in Zarvik, Zain's spoken-language project. Zarvik remains
the spoken language; Kelik is the programming language. The legacy
`// zarvik: X.Y` version header is accepted as an alias of
`// kelik: X.Y`.

### Added

- **Language (spec 1.0).** One command per line; `PAGE` with `HEAD`,
  `STYLE`, `BODY` and reserved `SCRIPT` blocks; leaves
  `H1`/`H2`/`H3`/`P`/`TEXT`/`ITEM`; containers
  `HEADER`/`NAV`/`MAIN`/`SECTION`/`FOOTER`/`DIV`/`LIST`/`TABLE`;
  prop blocks `IMAGE`/`LINK`/`BUTTON`/`INPUT`/`VIDEO`; `FORM` with
  `SUBMIT_FORM`/`OPEN_CONTACT` button actions; per-element style
  rules; `//` comments and a `// kelik: X.Y` version header.
- **Compiler pipeline.** Lexer → recursive-descent parser → typed AST
  (spans on every node) → semantic analyzer → code generation. No
  phase throws: every problem is a structured diagnostic with a
  stable KL code (KL1xxx lexer, KL2xxx parser, KL3xxx semantic,
  KL4xxx project), and output is null when any error occurred.
- **Canvas hybrid target (default).** A minimal HTML shell hosting a
  `<canvas>`; all layout and text are drawn by generated JavaScript
  with no HTML/CSS content elements. A visually-hidden semantic
  mirror (title/meta/JSON-LD plus text identical to the canvas
  content, clip technique rather than `display:none`, `<noscript>`
  fallback) keeps pages indexable and accessible without cloaking.
- **HTML target (`--target html`).** Lightweight semantic HTML/CSS:
  only-needed CSS rules, minified output, system fonts, lazy images,
  and JavaScript only when a button carries an action.
- **Deterministic output.** Same source + same options →
  byte-identical documents (no timestamps or randomness), with
  compile stats (bytes, gzip bytes, request count) for page-weight
  budgeting.
- **Agent-first layer.**
  - `grammar.json`: machine-readable language definition generated
    from `src/grammar.ts`, the single source of truth the semantic
    analyzer also imports — commands, props, required flags, value
    allowlists, children, examples, and the error-code table.
  - Structured diagnostics with machine-applicable fixes
    (`fix: { description, edits }`) for unclosed blocks, missing
    leaf strings, END mismatches, missing required props,
    `javascript:` URLs, and mistyped ACTION/TYPE values;
    `applyFix`/`applyEdits` apply them in reverse document order.
  - AST-as-JSON plus a canonical source printer with a stable
    round-trip (`parse(print(ast))` ≡ `ast` after `canonicalize()`).
  - Spec version plumbing: `ast.specVersion`, `ast.declaredVersion`
    from the `// kelik: X.Y` header, KL3016 on mismatch.
  - Agent CLI modes: `check --json`, `compile --json`, `ast`,
    `grammar`, `bench --json`, `migrate`; `docs/AGENTS.md` with a
    one-screen language card; `llms.txt`.
- **Plugins.** `plugin:NAME` commands registered without forking the
  compiler: generic parsing, prop-spec enforcement (KL3002/KL3006/
  KL3010), custom `check()` diagnostics, HTML + canvas renderers,
  grammar.json merging, KL3015 for unknown commands and KL3017 for
  malformed plugin definitions. Plugins load from `kelik.json` or
  via `compile(source, { plugins })`.
- **Projects.** `kelik.json` project files (`name`, `entry`,
  `outDir`, `target`, `plugins`) with `kelik build`.
- **Examples and tests.** Three example pages (plain, contact form,
  full site) and a Vitest suite covering every phase, both targets,
  plugins, the CLI, and the agent layer.

[1.0.0]: https://github.com/GitZayn/kelik/releases/tag/v1.0.0
