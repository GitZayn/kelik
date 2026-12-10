# Kelik

**Kelik is a small programming language for building websites, designed so
that AI agents (and people) cannot produce broken or unsafe pages with
it.** You write a page in plain, readable blocks — `PAGE`, `HEAD`, `BODY`,
`H1`, `BUTTON` — and the Kelik compiler turns it into a single
self-contained file that runs in any browser.

Why that matters, in order:

1. **Safe by construction.** Kelik has a *closed vocabulary*: the complete
   set of commands, properties, actions and input types is fixed and
   published in `grammar.json`. Author text is always a quoted string the
   compiler escapes for its context, URLs pass an allowlist (`http:`,
   `https:`, `mailto:`, `tel:`, relative — `javascript:` is a compile
   error), and there is no arbitrary JavaScript in Kelik source. An agent
   writing Kelik **cannot emit broken markup, unclosed tags, or script
   injection** — those are unrepresentable, not merely discouraged.
2. **Deterministic output.** Same source + same options → byte-identical
   file, every run, proof record included. Diffs and caches are
   trustworthy.
3. **Structured errors with machine-applicable fixes.** Every problem is a
   diagnostic with a stable code (`KL3002`, …), an exact source span, and
   for many errors a `fix` of concrete text edits an agent applies and
   re-checks. Agent output either compiles or fails fixably — never
   silently half-works.
4. **Verifiable output.** Every compiled page embeds a proof record
   (sizes, build hash, visible/mirror text hashes, request count,
   accessibility checks, budget compliance). Anyone can run
   `kelik verify page.html` and recompute every claim from the file
   itself. A page can also carry a weight contract (`BUDGET "20KB"`) the
   compiler enforces at build time.
5. **Lightweight.** Output is a single file with only-needed CSS, system
   fonts, and zero JavaScript unless a button carries an action. A plain
   page is **1,484 bytes** including its proof record (measured below).
   Lightweight is a real benefit, but it is the supporting claim — the
   four points above are the reason Kelik exists.

Kelik was created by Zain (Zee Developers). The language is specified in
[`docs/SPEC.md`](docs/SPEC.md) (spec 3.0); the compiler is version 3.0.0.

## Quick start

```sh
npm install
npm run build
node dist/cli.js compile examples/zee-developers.kelik
# -> zee-developers.html  (html target, the default since spec 2.0)
```

Pin a page to the canvas target in its `HEAD`, or per compile:

```kelik
HEAD
    TITLE "My Page"
    TARGET "canvas"
END HEAD
```

```sh
node dist/cli.js compile examples/zee-developers.kelik --target canvas
node dist/cli.js check examples/contact.kelik          # diagnostics, no output written
node dist/cli.js verify zee-developers.html            # recompute the proof record
node dist/cli.js build                                 # build a kelik.json project
```

Target selection order: `--target` flag (or `kelik.json` `"target"`)
→ the page's `HEAD TARGET` → **`html`**. An invalid `TARGET` value is
error KL3024 with a fix.

**Migrating from 1.x/2.x:** spec 2.0's breaking change was the
default target; spec 3.0's is layout geometry — background bands
now bleed edge-to-edge and the content column defaults to 860px.
Older files still compile. Add `TARGET "canvas"` to keep 1.x canvas
output; nest a band in a `DIV` for the old inset look, or set
`STYLE WIDTH "1100px"` for the old HTML measure. `kelik migrate
<file>` reports this per file, and compiling an older-major file
warns KL3016 with the same notes.

## Two output targets

### HTML target (default)

Semantic HTML + inline CSS, with a tiny action runtime only when the
page uses actions. Native text selection, native form controls, full
assistive-technology support, the smallest bytes. **This is the
recommended target for SEO-critical pages** — it is a full DOM with
zero hidden-text risk.

### Canvas target (`TARGET "canvas"` or `--target canvas`)

A hybrid document: a minimal shell whose visible layer is a `<canvas>`
drawn entirely by generated JavaScript (layout, text, hit-testing,
scrolling, forms), plus:

- a **visually-hidden semantic mirror** (`.kelik-mirror`) containing the
  *identical* content as real HTML with native landmarks
  (`header`/`nav`/`main`/`footer`), headings, links, image alt text and
  real labelled form controls — hidden with the CSS clip technique,
  never `display:none`;
- a built-in **Reader view** button that swaps the canvas for that same
  mirror rendered visibly (text selection, find-in-page, screen-reader
  parity), and back — one content source, so the two views can never
  diverge;
- full **keyboard support**: Tab/Shift-Tab traverse links, buttons,
  inputs and videos in reading order with a drawn focus outline,
  Enter/Space activate, and Tab past either end reaches the Reader
  view button;
- `<title>`/meta/JSON-LD from `HEAD`, and a `<noscript>` fallback that
  un-hides the mirror.

Canvas costs more bytes (fixed runtime, measured below) and drawn text
is selectable only in Reader view. Choose it when you want identical,
compiler-controlled rendering everywhere; choose HTML for native
behaviour and the smallest, safest-for-SEO output.

## Layout (v3.0)

Spec 3.0 makes real-world page geometry expressible on both targets:

- **Full-bleed bands.** A page-flow `HEADER`, `SECTION` or `FOOTER`
  with a `BACKGROUND` (colour or `linear-gradient(...)`) or
  `BACKGROUNDIMAGE` spans the full viewport width; its content stays
  in the centred column. Nest the band in a `DIV` when you want an
  inset box instead.
- **Content width.** Page-level `WIDTH "1100px"` in `STYLE` sets the
  column (480–1600px; default 860px) for the canvas column, the HTML
  `.wrap`, and the sidebar layout's main column.
- **Columns.** `COLUMNS` lays 2–4 `DIV`/`SECTION` children side by
  side (equal widths, `GAP` gutter) at ≥760px and stacks them below.
  Reading order, focus order and the mirror follow column order.
- **Instance props.** Leading style lines inside a container style
  that one instance (`BACKGROUND`, `PADDING`, `RADIUS`, `BORDER`,
  `SHADOW "card"|"soft"`, margins, …), overriding its element rule —
  how hero, card and call-to-action sections differ on one page.
- **Carousel.** `CAROUSEL` of `SLIDE` blocks (`SOURCE`/`ALT`/
  `CAPTION`) with arrows, dots, five-second auto-advance pausing on
  hover/focus, uniform cover `HEIGHT`, and `VISIBLE "3"` slides per
  view on wide screens.
- **Heroes and media.** `BACKGROUNDIMAGE` + `OVERLAY` + `BGALT` for
  photo heroes; `IMAGE RADIUS` for rounded corners; `IMAGE HEIGHT`
  for cover-cropped uniform photos (`POSITION "top"` anchors the
  crop); an `IMAGE` followed by `TEXT` is the caption pattern.
- **Calls to action.** `LINK` with `BACKGROUND` renders as a pill
  (for `tel:`/`https:` actions); `BUTTON VARIANT "outline"|"pill"`
  and `WIDTH "full"` cover the rest. `HEADER` with `STICKY "true"`
  pins while scrolling.

```kelik
STYLE
    WIDTH "1100px"
END STYLE
BODY
    SECTION
        BACKGROUND "linear-gradient(160deg,#022976,#01173f 55%,#010a1e)"
        PADDING "56px 0px"
        H1 "Learn. Drive. Succeed."
        COLUMNS
            DIV
                LINK
                    TEXT "Call now"
                    URL "tel:+447729820644"
                    BACKGROUND "#d90416"
                    WIDTH "full"
                END
            END
            DIV
                LINK
                    TEXT "WhatsApp us"
                    URL "https://wa.me/447729820644"
                    BACKGROUND "#1faa55"
                    WIDTH "full"
                END
            END
        END
    END
    COLUMNS
        DIV
            BACKGROUND "linear-gradient(170deg,#102f63,#0d2b5c)"
            RADIUS "18px"
            PADDING "26px"
            SHADOW "soft"
            H3 "Patient tuition"
            P "Calm, structured lessons."
        END
        DIV
            BACKGROUND "linear-gradient(170deg,#102f63,#0d2b5c)"
            RADIUS "18px"
            PADDING "26px"
            SHADOW "soft"
            H3 "Test routes"
            P "Local routes, practised properly."
        END
        DIV
            BACKGROUND "linear-gradient(170deg,#102f63,#0d2b5c)"
            RADIUS "18px"
            PADDING "26px"
            SHADOW "soft"
            H3 "Mock tests"
            P "A full mock before the real thing."
        END
    END
END BODY
```

The full worked example is
[`examples/layout.kelik`](examples/layout.kelik) (sticky header,
photo hero, three-column cards, carousel, rounded cover image);
screenshots are in `docs/screenshots/layout-desktop.png`,
`layout-mobile.png` and `layout-tutorial.png`. Layout mistakes are
diagnostics, not silent breakage: KL3025 (columns/carousel/sticky
placement), KL3026 (invalid sizes, with fixes), KL3027 (hero image
without `BGALT`).

## Click-to-Edit (v2.1)

Compile a page editable, click any text in the browser, type, and
save the updated `.kelik` source — the round-trip is mechanical:
each editable element carries a source span pointing at its string
literal, and a commit replaces exactly that literal (with proper
escaping), so the downloaded source is always a valid Kelik program.

```bash
kelik compile examples/edit-demo.kelik --edit
# -> edit-demo.edit.html  (canvas target, edit mode)
```

Open `edit-demo.edit.html`, click a heading, paragraph, list item,
table cell, link or button text, and edit it in place (Enter
commits, Esc cancels, Tab moves through the page's text in reading
order, Enter on focused text opens its editor). The toolbar's
**Save .kelik** downloads the updated source; recompile it for a
fresh proof record. **Copy source** and **Reset** do what they say,
and a dirty indicator tracks unsaved changes.

- `HEAD EDIT TRUE` makes every compile of a page an edit compile;
  `--edit` does it for one compile. Editing is a canvas feature, so
  edit mode selects the canvas target — if the page declares
  `TARGET "html"`, the CLI prints a note that edit mode overrides it.
- Editing is **text-only** in v1: blocks cannot be added, removed or
  reordered, and styles/URLs are not editable. Elements whose text
  has no source literal (a link defaulting to its URL, the proof
  badge) are not editable.
- Edit pages carry a valid proof (`kelik verify` passes unedited);
  after in-browser edits, recompile the saved source. Budgets count
  the edit runtime (reported as the `edit-runtime` part).
- Normal compiles are unaffected: no edit runtime is emitted, and
  output matches the current spec apart from proof version fields.

![Click-to-Edit: the edit-demo page with its toolbar and an open heading editor](docs/screenshots/edit-mode.png)

## EXPLAIN mode (v2.2)

`kelik explain page.kelik` prints a plain-English walkthrough of a
page: what it says, how it is structured, what it costs, and what
to fix. Everything in it is measured — compiled sizes for both
targets, WCAG contrast ratios from the proof record, the real
heading outline — and its suggestions come only from checks that
actually failed, each with the Kelik snippet that fixes it. A file
with compile errors still gets a walkthrough of what the parser
recovered, with plain-English "what to do" guidance per error.

```sh
kelik explain examples/zee-developers.kelik
```

Real output (excerpt):

```
# Explain: examples/zee-developers.kelik

## Page summary

- Title: "Zee Developers | Web Design"
- Description: "Professional website development services"
- Target: html (the default: native semantics, smallest output, recommended for SEO-critical pages)
- Sizes: html 4,677 bytes, canvas 24,349 bytes (no BUDGET set).
- Reading: 2 paragraphs, about 27 words — roughly 1 minute to read.

## Structure

- A header at the top of the page headed "Zee Developers", with 3 links.
- The main content area headed "We Build Modern Websites", with 1 paragraph, 1 image, 1 button, 3 list items.
- A footer at the bottom of the page with 1 paragraph.
- In total: 1 list (3 items), 1 image.

## Heading outline

- H1 Zee Developers
- H1 We Build Modern Websites
  - H2 Our Services
…
## Suggestions

1. The page has 2 H1 headings; one main heading keeps the outline (and search signals) clear. Demote the extra H1 "We Build Modern Websites" to H2.
   Fix:
     H2 "We Build Modern Websites"
2. The button colour pair #ffffff on #1677ff measures 4.1:1, below the WCAG 4.5:1 minimum for body text — some readers will struggle to read it. #000000 on the same background passes.
   Fix:
     STYLE
         BUTTON
             COLOR "#000000"
         END
     END STYLE
3. The image /images/website.jpg declares no WIDTH, so the page layout shifts when it loads. Reserving its width keeps text still.
```

`kelik explain --json` emits the same report as structured JSON
(title, target, sizes, budget, outline, blocks, forms, links,
style/contrast, checks, suggestions, diagnostics — schema in
SPEC §13.2), and `explain()`/`renderExplainText()` expose it in
the API. Diagnostics and explain headings can be localised with
`--lang` (English complete; Urdu is a stub locale proving the
mechanism — untranslated messages fall back to English and are
marked `fallback` in JSON):

```sh
kelik check page.kelik --lang ur --json
kelik explain page.kelik --lang ur
```

## Voice authoring (v2.3)

`kelik voice` turns spoken-style commands into Kelik source with a
deterministic, rule-based parser — no AI, no network, works offline.
You (or a speech-to-text tool) supply the transcript as text; the
parser understands commands, and the generated page is checked
before it is written.

```sh
kelik voice --transcript examples/voice-demo.txt   # writes my-bakery.kelik
kelik voice --help                                  # every understood command
```

A real transcript → output pair:

```text
create a page called My Bakery
set the description to Fresh bread baked daily
add a heading Welcome to My Bakery
add a list with items Sourdough, Croissants and Cakes
add a dark button Order Now
make the heading kelik green
add a contact form
set a budget of 20 KB
```

```kelik
PAGE "My Bakery"

HEAD
    TITLE "My Bakery"
    DESCRIPTION "Fresh bread baked daily"
    BUDGET "20KB"
END HEAD

STYLE
    H1
        COLOR "#04AA6D"
    END
    …
END STYLE

BODY
    H1 "Welcome to My Bakery"
    LIST
        ITEM "Sourdough"
        ITEM "Croissants"
        ITEM "Cakes"
    END
    BUTTON
        TEXT "Order Now"
        VARIANT "dark"
    END
    FORM "Contact Form"
        …
    END
END BODY

END PAGE
```

(The full pair is committed: [`examples/voice-demo.txt`](examples/voice-demo.txt)
→ [`examples/voice-demo.kelik`](examples/voice-demo.kelik), 16 commands,
checks clean, compiles inside its 20KB budget.)
Ununderstood lines never abort the run: they are reported with a
reason and the closest understood command, the rest still generates
a page, and the exit code distinguishes clean (0) from partial (1).

**Can Kelik listen?** The microphone half lives in Kelik Studio
(browser Web Speech API → transcript → this same parser); the
contract is specified now, Studio comes later. **"Make a website
like this"?** Free-form descriptions are the AI-agent path
(`grammar.json` + [`docs/AGENTS.md`](docs/AGENTS.md) + the
check/explain/verify loop) — the deterministic parser does not
understand descriptions, and says so. All three paths are
documented honestly in [`docs/VOICE.md`](docs/VOICE.md), including
the Zarvik alias commands (`keli page …`) with their guide
citations. API: `voiceToKelik(transcript)` →
`{ source, diagnostics, skipped, ok, partial, … }`.

## SEO: what we know and what we are measuring

- **HTML target:** ordinary semantic HTML. Nothing hidden, nothing
  unusual for a crawler to process. Use it when search matters most.
- **Canvas target:** the mirror makes the page **indexable** — a crawler
  can read the same headings, paragraphs, links and alt text a visitor
  sees drawn, because the mirror text is identical to the visible
  content by construction. That is an accessibility pattern (the text
  equivalent of the canvas, like `alt` text for an image), not
  cloaking, and the equivalence is machine-verifiable: the proof record
  hashes both texts and `kelik verify` recomputes them. The proof
  guarantees the mirror matches the canvas — it is **not** a guarantee
  from Google about indexing or ranking.
- **What we do not claim:** ranking equivalence between canvas and HTML
  output. Indexable is not the same as ranking the same; ranking
  depends on relevance, links, authority and many other factors.
  Whether search engines extract canvas-mirror content as completely
  as HTML content is an empirical question, and Kelik ships the
  measuring instrument instead of an assertion:
  [`examples/seo-test/`](examples/seo-test/README.md) contains two
  identical-content pages (one per target) and a Search Console
  comparison protocol (URL Inspection rendered HTML, heading
  extraction, exact-phrase indexing, 7/28-day repeats, success
  criteria).

## What Kelik is not

- **Not a general HTML replacement.** The vocabulary is closed by
  design: no arbitrary HTML, CSS or JavaScript, no custom elements, no
  escape hatch. If a page needs a widget Kelik cannot express, Kelik
  is the wrong tool for that page (plugins can add commands, within
  the same safety model).
- **Not a multi-page framework.** Each `.kelik` file is one page.
  Shared headers/footers are repeated per file (2.0 has no
  includes/templates — see the honest limits in
  [`docs/SHOWCASE.md`](docs/SHOWCASE.md)).
- **Not a backend.** Ordinary `FORM`s validate and acknowledge in
  the browser; sending enquiries anywhere real needs a form
  endpoint, as with any static site. Kelik Data (§13.5) is the one
  exception: `DATAFORM` writes records to a GitHub repository —
  still no server of yours, but GitHub is the backend, with its
  rate limits and commit-per-write cost.
- **Canvas is not native HTML.** Even with landmarks, Reader view and
  keyboard support, canvas text selection exists only in Reader view,
  mobile virtual keyboards/IME have no native field to attach to, and
  form fields lack native autofill. The HTML target has none of these
  limits.

## Measured output sizes

Compiler `stats.bytes`, Kelik 3.1.0, bundled examples. Every size
includes the embedded proof record (~1.1 KB) and, on canvas, the
Reader view and mirror. Canvas runtime chunks are feature-gated:
pages that use columns, carousels, sticky bands or hero images pay
for those engines; plain pages stay close to their pre-3.0 weight.

| Example | HTML target | gzip | Canvas target | gzip |
| --- | ---: | ---: | ---: | ---: |
| `plain.kelik` | 1,484 B | 636 B | 17,070 B | 6,266 B |
| `contact.kelik` | 2,854 B | 1,294 B | 17,751 B | 6,485 B |
| `zee-developers.kelik` | 4,677 B | 2,044 B | 24,349 B | 8,594 B |
| `budget.kelik` (budget 26,000) | 2,528 B | 1,100 B | 20,204 B | 7,434 B |
| `tutorial.kelik` (TARGET canvas) | — | — | 39,867 B | 13,524 B |
| `layout.kelik` (TARGET canvas) | 12,530 B | 4,180 B | 42,176 B | 14,055 B |
| `edit-demo.kelik` (edit mode) | — | — | 45,625 B | 14,896 B |

The edit-mode row includes the edit runtime (edit JS + toolbar +
the embedded source and span map, which grow with the page),
reported per compile as the `edit-runtime` part. Before 3.0 the
plain page measured 1,409 B (html) / 16,655 B (canvas) and the
tutorial 5,743 B / 27,576 B; the 3.0 growth is the layout engine
(full-bleed bands, text styles, columns/carousel/sticky chunks —
feature-gated, so a page pays only for the constructs it uses) and
the HTML `.wrap` column. In 3.1 the plain canvas page got
*smaller* (17,070 B) because more runtime chunks are gated
(box layout, video, quote, chip flow); feature-rich pages pay for
the mobile menu, call bar and code chrome they use.

How to read this honestly:

- The **HTML target** is small because the compiler emits only what
  the page uses: CSS rules only for elements present, **zero
  JavaScript** when the page has no actions, system fonts, minified
  output, lazy images. The test suite enforces budgets including the
  proof record (plain page < 1,500 B; the Zee Developers page
  < 3,400 B), and authors can enforce their own with `BUDGET`.
- The **canvas target** pays a fixed cost: the layout/drawing/
  hit-testing/keyboard/forms runtime + Reader view +
  scene/theme/mirror/proof. Content growth on top is small (plain →
  full marketing page ≈ +1.5 KB), and 3.0's optional layout chunks
  (columns, carousel, sticky, hero backgrounds, pill links) are
  emitted only when the scene uses them — measured per compile in
  `parts` (`runtime`, `reader`, `mirror`, `proof`, …).
- Both targets are single self-contained files (images the page
  references are the only extra requests). `stats` reports `bytes`,
  `gzipBytes` and `requests` so page weight is never a guess.

A fuller comparison — a four-page driving-school site in Kelik vs the
same site hand-written in HTML/CSS/JS, with line counts, per-page
weights, first-visit vs repeat-visit costs, and the errors the
compiler caught during authoring — is in
[`docs/SHOWCASE.md`](docs/SHOWCASE.md).

## Language tour

```kelik
// kelik: 3.0
PAGE "Hello"

HEAD
    TITLE "Hello Page"
    DESCRIPTION "My first Kelik page"
    LANGUAGE "English"
    BUDGET "20KB"
    BADGE TRUE
END HEAD

STYLE
    BACKGROUND "#F5F8FC"
    COLOR "#172B4D"
    FONT "Arial"

    BUTTON
        BACKGROUND "#1677FF"
        COLOR "#FFFFFF"
        RADIUS "8px"
    END
END STYLE

BODY
    H1 "Hello, world"
    P "This page was written in Kelik."

    BUTTON "Learn More"

    FORM "Contact Form"
        INPUT
            TYPE "EMAIL"
            NAME "Email"
            PLACEHOLDER "Enter your email"
            REQUIRED TRUE
        END

        BUTTON
            TEXT "Submit"
            ACTION "SUBMIT_FORM"
        END
    END
END BODY

END PAGE
```

- **Blocks** open with a keyword and close with `END` (named closers
  like `END BODY` preferred). Mismatched ends are KL2005.
- **HEAD props:** `TITLE`, `DESCRIPTION`, `LANGUAGE`, `AUTHOR`,
  `BUDGET`, `BADGE`, `TARGET` (`"html"` | `"canvas"`).
- **Leaf commands** take one string: `H1`, `H2`, `H3`, `P`, `TEXT`,
  `ITEM`, `CODE` (monospace box), `CELL` (table cell).
- **Containers:** `HEADER`, `NAV`, `MAIN`, `SECTION`, `FOOTER`, `DIV`,
  `LIST`, `TABLE` (with `ROW`/`CELL`), `SIDEBAR` (tutorial chapter
  nav), `COLUMNS` (2–4 `DIV`/`SECTION` columns), `CAROUSEL` (of
  `SLIDE`s), `FORM` (optional title string). Containers may start
  with instance style props (`BACKGROUND`, `PADDING`, …) that style
  that one instance.
- **Property blocks:** `IMAGE` (`RADIUS`, cover `HEIGHT`/`POSITION`),
  `LINK` (pill form with `BACKGROUND`), `BUTTON` (`VARIANT`
  `primary|dark|outline|pill`, `WIDTH "full"`), `INPUT`, `VIDEO`,
  `SLIDE` take `KEY "value"` / `KEY TRUE` lines; `BUTTON "text"` is
  inline shorthand.
- **Actions** are closed (`OPEN_CONTACT`, `SUBMIT_FORM`); anything
  else is KL3004. No arbitrary JavaScript exists in Kelik source.
- **Strings** support `\"`, `\\`, `\n`; `//` starts a comment;
  keywords are case-insensitive (write UPPERCASE).

Full language: [`docs/SPEC.md`](docs/SPEC.md). Examples:
[`examples/`](examples/README.md).

## Page-weight budgets and proof records

`HEAD BUDGET "20KB"` (decimal units; `KiB`/`MiB` binary) makes page
weight a contract: over budget fails compilation with KL3022 naming
the size, overage and largest contributors; within 10% warns KL3023;
a malformed budget is KL3021 with a fix. A `kelik.json` `"budget"`
sets the project default; a page `BUDGET` overrides it. Budgets are
checked per target against the whole emitted document.

Every output embeds a **proof record** (same compact JSON in an HTML
comment and `<meta name="kelik-proof">`): byte/gzip sizes, a
deterministic build hash, SHA-256 of visible text and mirror text
(equal on every valid page — the anti-cloaking rule, machine-checked
by third parties with `kelik verify`, and explicitly not a Google
guarantee), external-request count, accessibility checks (ALT
coverage, heading order, WCAG contrast pairs), budget and badge
claims. `kelik verify` recomputes all of it from the file; flipping
any content byte fails. `BADGE TRUE` renders a small verified footer
badge ("Built with Kelik · {size} · verified"); absent, it costs zero
bytes.

## CLI reference

```
kelik compile <input.kelik> [-o output.html] [--target html|canvas] [--edit] [--lang en|ur] [--json]
kelik check   <input.kelik> [--target html|canvas] [--edit] [--lang en|ur] [--json]
kelik explain <input.kelik> [--target html|canvas] [--lang en|ur] [--json]
kelik verify  <file.html> [--json]
kelik build   [dir]
kelik ast     <input.kelik>
kelik grammar
kelik migrate <input.kelik>
kelik bench   [files...] [--json]
kelik voice   --transcript <file|-> [-o page.kelik] [--stdout] [--json]
kelik db create [name] [--file page.kelik] [--json]
kelik db migrate [--file page.kelik] [--json]
kelik db status  [--file page.kelik] [--json]
kelik --version | --help
```

Exit codes: `0` success (warnings allowed), `1` compile/read errors,
`2` usage errors. (`voice` exits 0 when every command was understood
and the generated source checks clean, 1 on partial success — skipped
lines reported, source still written; `explain` exits 0 whenever a walkthrough could be
produced, even for a page with errors; 1 only when no `PAGE` could be
read.) `--json` modes exist so agents and editors never
parse human output. `check` codegens internally, so budget
diagnostics measure the real output for the resolved target.

Project format (`kelik.json`, optional): `name`, `entry` (default
`main.kelik`/`index.kelik`), `outDir` (default `dist`), `target`
(`"html"`/`"canvas"`; overrides `HEAD TARGET` in builds; unset =
page `TARGET`, then html), `budget`, `plugins`, `data` (Kelik Data
connection, written by `kelik db create`). Invalid fields are
KL4001/KL4002.

## Kelik Data — GitHub-as-Database (v3.3)

A page can carry a real database with no server: records live as
JSON in a GitHub repository, and the compiled page reads and
writes them from the browser through the GitHub Contents API.

```kelik
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "owner/repo"
    FIELD "name" TEXT PRIVATE REQUIRED
    FIELD "phone" TEL PRIVATE
    FIELD "item" TEXT
    SUBMIT "pr"
END DATA
BODY
    DATATABLE "orders"
        EDITABLE TRUE
    END DATATABLE
    DATAFORM "orders"
        TITLE "Place an order"
        SUBMIT "pr"
        BUTTON "Send order"
    END DATAFORM
END BODY
```

- `kelik db create orders` makes the private repository, writes
  `schema.json` + empty table files, and records the connection in
  `kelik.json` (no secrets). `kelik db migrate` applies schema
  changes (records preserved); `kelik db status` shows counts and
  drift. The token comes from `KELIK_GITHUB_TOKEN` or a prompt.
- **PRIVATE fields are encrypted in the browser** (AES-GCM, key
  from the sign-in password via PBKDF2) — GitHub stores only
  ciphertext. The compiler *fails the build* if PRIVATE fields
  target a public repository (KL3033), and a token in source is a
  hard error (KL3030). Tokens live only in the visitor's browser,
  encrypted.
- `SUBMIT "pr"` turns public submissions into Pull Requests the
  owner merges to accept. Writes merge through SHA conflicts with
  bounded retry; reads fall back to a local cache with an honest
  offline banner. The proof record carries schema-hash claims
  that `kelik verify` recomputes.

Honest limits: every write is a GitHub commit, so this suits
small sites (orders, enquiries, bookings), not high-volume apps;
concurrent edits to the same record resolve to the newer write;
anyone with the password + a repo token can read PRIVATE fields
(lose the password, lose those values); anonymous submissions to
a *private* repository need sign-in (fully anonymous forms need a
public repository, which cannot hold PRIVATE fields). Full
semantics: SPEC §13.5.

## For AI agents

- **`kelik grammar`** prints `grammar.json`: every command, property,
  action, input type, target (plus `defaultTarget`) and error code,
  generated from the compiler's single source of truth
  (`src/grammar.ts`) so it cannot drift from the analyzer.
- **`kelik check --json`** returns structured diagnostics with stable
  codes, spans, and `fix` edits. Apply fixes in reverse document
  order (`applyFix`/`applyEdits` in the API), recompile, repeat.
- **`kelik explain --json`** returns the structured walkthrough
  (SPEC §13.2): measured sizes/budget, outline, block summaries,
  forms/links inventories, contrast pairs, pass/fail checks, and
  suggestions with fix snippets — an agent's fastest way to review
  a page it (or a person) wrote.
- **Programmatic API:** `compile(source, { target, plugins,
  defaultBudget, edit, lang })` → `{ output, diagnostics, ast, target,
  stats, proof, parts, edit, editNote, editSpans }`;
  `explain(source, { lang })` → the walkthrough report;
  `voiceToKelik(transcript)` → `{ source, diagnostics, skipped, ok, partial }`;
  `pageTarget`/`resolveTarget`, `buildScene`/`buildSceneWithEdit`/
  `focusOrder`, `applySpanEdit`/`escapeKelikString` (the same
  span-replacement logic the edit runtime uses),
  `verifyDocument`, `print` (AST round-trips through the printer).
  `compile()` never throws.
- **Plugins** add `plugin:NAME` commands through a documented API
  (see `examples/plugins/`); `kelik bench` measures size/speed so
  improvements are proven.
- **Agent docs:** [`docs/AGENTS.md`](docs/AGENTS.md) (workflow +
  one-screen language card) and [`llms.txt`](llms.txt).

## Editor support

[`editors/vscode/`](editors/vscode/README.md): TextMate highlighting
generated from `grammar.json` (`scripts/gen-textmate.mjs`), snippets,
and live diagnostics via `kelik check --json` on open/save
(`kelik.cliPath` setting).

## Security model

Safe by construction, not sanitised afterwards: all text escaped per
context (HTML text/attributes, JS string literals, `</script>`
breakout — adversarial strings are in the test suite); closed action
and input-type vocabularies (KL3004/KL3008); URL allowlist (KL3003);
style values cannot break out of their declaration (KL3019);
duplicate form ids are errors (KL3013); the canvas mirror is
generated from the same scene the canvas draws and its equivalence
is proof-checked. Plugins are local code with compiler-level trust —
only load plugins from sources you trust.

## Architecture

```
page.kelik → Lexer → Parser → AST → Semantic Analysis → CodeGen ─┬─ html target
                                                                  └─ canvas target
                                                       (proof record embedded by both)
```

Every phase reports structured diagnostics instead of throwing.
`src/grammar.ts` is the single source of truth for language tables;
the analyzer imports it and `grammar.json` serializes it.

## Milestone status

| # | Milestone | Status |
|---|-----------|--------|
| 1–12 | Foundation → project format | Done |
| 13 | Agent-first layer (grammar, fixes, AST JSON, migrate) | Done |
| 14 | Self-improvement loop (plugins, bench) | Done |
| 15 | Budget contract + proof records (1.2) | Done |
| 16 | External-review fixes (2.0): html default, canvas a11y + Reader view, honest positioning, VS Code extension, npm prep, showcase + SEO test | Done |
| 17 | Click-to-Edit (2.1): editable canvas pages, source-span round-trip, Save .kelik | Done |
| 18 | EXPLAIN mode + i18n mechanism (2.2): plain-English walkthroughs with measured checks/suggestions, `--lang en|ur` | Done |
| 19 | Voice authoring (2.3): deterministic transcript parser, `kelik voice`, Studio microphone contract, Zarvik aliases | Done |
| 20 | Layout parity (3.0): full-bleed bands, COLUMNS, CAROUSEL, sticky/hero/component styling, WH Driving School acceptance rebuild | Done |
| 21 | Mobile parity + renderer quality (3.1): hamburger nav, CALLBAR, ACCENT, collapsible chapters, CODE chrome | Done |
| 22 | Native scroll (3.2): fixed-canvas scrolling, touch direction lock, DPR cap, SVG supersampling | Done |
| 23 | Kelik Data (3.3): GitHub-as-Database — DATA/ACCOUNT/DATATABLE/DATAFORM, compiler-enforced encryption, PR submissions, `kelik db` | Done |
| 24 | Playground (Kelik Studio) | Not started — voice contract defined in docs/VOICE.md |
| 25 | Testing | 442 tests, all passing |
| 26 | Release | Prepared (npm pack verified; publish is Zain's step — see RELEASE.md) |

Full reports: [`docs/MILESTONES.md`](docs/MILESTONES.md). Changelog:
[`CHANGELOG.md`](CHANGELOG.md).

## Contributing / testing

```sh
npm install
npm run build        # tsc -> dist/
npm test             # vitest run (387 tests)
npm run typecheck    # tsc --noEmit
npm run gen-grammar  # regenerate grammar.json + TextMate grammar
```

Suites by phase: lexer, parser, semantic, codegen, canvas,
target-a11y (target selection, focus order, Reader view), cli,
budget-proof, edit-mode (Click-to-Edit spans, round-trips, goldens),
layout (3.0 bands/columns/carousel/sticky/hero geometry via a vm
runtime harness, KL3025–KL3027, proof + determinism),
explain (walkthrough, suggestions, JSON schema), i18n (catalogs,
fallback marking, --lang), voice (transcript fixtures, partial
success, Zarvik aliases, CLI/stdin/JSON),
agent, plugins, bench, tutorial-layout, showcase,
vscode-grammar. House rules: new language behaviour needs a spec
entry, a stable diagnostic code, and a test; output-size regressions
fail the byte-budget tests; the canvas mirror must always match the
drawn content exactly; ranking claims require measurement, not
assertion.

## License

MIT
