# Kelik Examples

Small programs that show what Kelik looks like and what the compiler
produces. Compile any of them with:

```sh
node dist/cli.js compile examples/zee-developers.kelik
# html target (default since spec 2.0): semantic HTML/CSS
node dist/cli.js compile examples/zee-developers.kelik --target canvas
# canvas target: hybrid document — canvas visuals + semantic mirror + Reader view
```

## `plain.kelik` — the smallest useful page

The minimal Kelik program: a `PAGE` with a `HEAD` (just a `TITLE`) and a
`BODY` with one heading and one paragraph.

```kelik
PAGE "Plain"
HEAD
    TITLE "Plain Page"
END HEAD
BODY
    H1 "Hello"
    P "No actions here."
END BODY
END PAGE
```

What it demonstrates:

- The basic `PAGE` / `HEAD` / `BODY` / `END` block structure.
- The lightweight guarantee: because the page uses no actions, forms or
  navigation, the compiled output contains **no JavaScript at all** and only
  the CSS rules the page actually needs. The test suite budgets this example
  at **under 1,500 bytes** of HTML (including the proof record).

## `contact.kelik` — forms and inputs

A contact page with a `FORM` containing two `INPUT`s (text and email, both
`REQUIRED TRUE`) and a `BUTTON` whose `ACTION` is `SUBMIT_FORM`.

What it demonstrates:

- `FORM "title"` blocks and `INPUT` property blocks
  (`TYPE`, `NAME`, `PLACEHOLDER`, `REQUIRED`).
- Boolean property values (`REQUIRED TRUE`).
- How `SUBMIT_FORM` becomes a real `type="submit"` button in the output.
- Semantic checks that protect forms: invalid input types (KL3008) and
  duplicate generated input ids (KL3013) are compile-time errors.

## `zee-developers.kelik` — a full marketing page

A complete small-business homepage: header with navigation, a hero section
with an image and a call-to-action button, a services list, and a footer —
plus a `STYLE` block with global colours and a `BUTTON` rule.

What it demonstrates:

- `STYLE` blocks: global properties (`BACKGROUND`, `COLOR`, `FONT`) and
  per-element rules (`BUTTON` with `BACKGROUND`, `COLOR`, `RADIUS`).
- Layout containers: `HEADER`, `NAV`, `MAIN`, `SECTION`, `FOOTER`, `LIST`.
- `LINK` property blocks (`TEXT` + `URL`), `IMAGE` (`SOURCE` + `ALT`, compiled
  with `loading="lazy"`), and a `BUTTON` with `ACTION "OPEN_CONTACT"` (compiled
  to a `data-kelik-action` attribute plus the small action runtime).
- The lightweight guarantee at real-world scale: the test suite budgets this
  example at **under 3,400 bytes** of HTML (including the proof record).

## `tutorial.kelik` — a W3Schools-style tutorial page (v1.1)

A documentation page built from the v1.1 tutorial-layout features: a dark
`HEADER` band with logo and right-aligned nav, a `SIDEBAR` with chapter
links (`ACTIVE TRUE` on the current chapter), `CODE` example boxes, a
`TABLE` of `ROW`/`CELL` with a header row, a yellow note `SECTION`, and a
`VARIANT "dark"` next-chapter button.

What it demonstrates:

- The two-column tutorial layout on the canvas target (sidebar column at
  ≥760px, link row below) and its `<aside>` equivalent on the HTML target.
- `CODE` boxes with escaped, line-broken source text on both targets.
- Header-row tables with zebra striping, and section background bands.

## `budget.kelik` — the budget contract and proof badge (v1.2)

A page that promises to stay under 20KB (`BUDGET "20KB"`) and shows its
proof badge (`BADGE TRUE`).

What it demonstrates:

- The budget contract: compilation fails (KL3022) if either target's
  output exceeds the budget, and warns (KL3023) within 10%.
- The embedded proof record: `kelik verify budget.html` recomputes
  every claim (sizes, build hash, mirror equivalence, contrast,
  budget, badge) from the file itself.
- The footer badge — "Built with Kelik · {size} · verified" — whose
  size text is itself a verified claim.

## `layout.kelik` — layout parity (3.0)

The 3.0 layout showcase: a sticky header, a full-bleed photo hero
(`BACKGROUNDIMAGE` + `OVERLAY` + `BGALT`), a 1100px content column
(`STYLE WIDTH`), three-column cards (`COLUMNS` + instance props),
a `CAROUSEL` of `SLIDE`s, and a rounded cover image with a TEXT
caption. Image paths are placeholders — drop real photos beside
the compiled page.

```sh
node dist/cli.js compile examples/layout.kelik            # canvas (TARGET)
node dist/cli.js compile examples/layout.kelik --target html
node dist/cli.js verify layout.html
```

Screenshots: `docs/screenshots/layout-desktop.png`,
`layout-mobile.png`, `layout-tutorial.png`. Covered by
`tests/layout.test.ts`.

## `edit-demo.kelik` — Click-to-Edit (2.1)

A small bakery page built to be edited in the browser. It declares
`EDIT TRUE`, so every compile is an edit compile:

```sh
node dist/cli.js compile examples/edit-demo.kelik --edit
# -> edit-demo.edit.html (canvas target, edit mode)
```

Open the output and click any heading, paragraph, list item, table
cell, link or button text to edit it in place (Enter commits, Esc
cancels; Tab walks the text in reading order). **Save .kelik**
downloads the updated source — each commit replaced exactly one
string literal, so the download is always valid Kelik; recompile it
for a fresh proof record. Editing is text-only: blocks cannot be
added or removed. Screenshot: `docs/screenshots/edit-mode.png`.

## `showcase-driving-school/` — a four-page site (2.0)

A complete UK driving-school website (home, prices, recent passes,
contact form) on the default html target, with the same site
hand-written in HTML/CSS/JS beside it for comparison. Measured
numbers, the authoring check-loop log, and honest limits:
[`docs/SHOWCASE.md`](../docs/SHOWCASE.md).

## `seo-test/` — canvas vs HTML indexability measurement (2.0)

Two identical-content pages differing only in `TARGET`, plus the
Search Console protocol for measuring whether the canvas mirror is
indexed as completely as HTML. Kelik claims indexability, not
ranking equivalence — this folder is how the open question gets
measured.

## Running the examples through the tests

`tests/codegen.test.ts` compiles the first three examples,
`tests/tutorial-layout.test.ts` covers `tutorial.kelik`,
`tests/layout.test.ts` covers `layout.kelik`, and
`tests/edit-mode.test.ts` covers the Click-to-Edit round-trip; all
assert on the output (titles, headings, list items, form behaviour,
byte budgets, CSS trimming, image lazy-loading, edit spans), so the
examples double as regression tests.

## `voice-demo.txt` → `voice-demo.kelik` — voice authoring (2.3)

A spoken-style command transcript and the exact Kelik source
`kelik voice` generates from it (16 commands: page, description,
heading, list, section with a table, link, dark button, colours,
contact form, budget).

```sh
node dist/cli.js voice --transcript examples/voice-demo.txt
# writes my-bakery.kelik — identical to examples/voice-demo.kelik
node dist/cli.js check examples/voice-demo.kelik   # No problems found.
```

What it demonstrates:

- The deterministic transcript parser: same transcript,
  byte-identical source, checked internally before writing.
- The three voice paths in [`docs/VOICE.md`](../docs/VOICE.md):
  command transcripts (this), microphone listening in Kelik
  Studio (contract), and free-form agent intent.
