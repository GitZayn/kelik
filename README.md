# Kelik

**Kelik is a small programming language for building websites.** You write a
page in plain, readable blocks — `PAGE`, `HEAD`, `BODY`, `H1`, `BUTTON` — and
the Kelik compiler turns it into a single self-contained file that runs in
any browser. No frameworks, no build chains, no dependency trees: one
`.kelik` file in, one `.html` file out.

Kelik was created by Zain (Zee Developers) with one rule above all others:
**the output must be lighter than hand-written HTML/CSS, so sites load
fast.** Everything in the compiler — the grammar, the code generators, the
test budgets — serves that rule and the people (and AI agents) writing
Kelik.

## Quick start

```sh
npm install
npm run build
node dist/cli.js compile examples/zee-developers.kelik
# -> zee-developers.html  (canvas target, the default)
```

For classic HTML/CSS output instead:

```sh
node dist/cli.js compile examples/zee-developers.kelik --target html
```

Check a file without writing output, or build a whole project:

```sh
node dist/cli.js check examples/contact.kelik
node dist/cli.js build            # reads kelik.json in the current directory
```

## Two output targets

### Canvas target (default) — a hybrid document

`kelik compile page.kelik` produces a **hybrid document**:

- A minimal HTML shell whose only visible element is a `<canvas>`. All
  layout, text and interaction are drawn by generated JavaScript — headings,
  paragraphs, buttons, links, images, forms — with hit-testing, pointer
  cursors, scrolling, and full keyboard support (Tab to move between
  interactive regions, Enter to activate, a visible focus ring).
- A **visually-hidden semantic mirror layer** (`.kelik-mirror`) containing the
  *identical* content as real HTML — headings, paragraphs, links, image alt
  text — hidden with the CSS clip technique (never `display:none`).
- `<title>` and meta description from the `HEAD` block, plus JSON-LD
  `WebPage` structured data.
- Accessibility wiring: the canvas carries `role="img"`, an `aria-label`,
  `aria-describedby` pointing at the mirror, and `tabindex="0"`.
- A `<noscript>` fallback that un-hides the mirror, so the page still reads
  correctly with JavaScript disabled.

**SEO, honestly:** Google indexes the mirror text, the meta tags and the
JSON-LD — the same content a visitor sees drawn on the canvas. The canvas
*pixels* themselves are not indexed, and ranking still depends on content
quality and backlinks exactly like any other site; Kelik gives Google
clean, structured, identical content to index, not a ranking shortcut. The
mirror is an accessibility pattern (the text equivalent of the canvas,
like alt text for an image), **not cloaking**: the compiler guarantees —
and the test suite verifies — that every string in the mirror comes from
the source program and matches what the canvas draws.

Trade-offs of the canvas target, stated plainly:

- **Larger output.** The drawing/hit-testing/keyboard runtime is a fixed
  cost of roughly 11 KB (see measured sizes below). A canvas page is
  bigger than its HTML-target equivalent.
- **No text selection** of the drawn content, and find-in-page works on
  the mirror text rather than the pixels.
- **Accessibility is good but not native.** Screen readers get the mirror
  and the canvas labelling; keyboard users get real focus handling. It is
  still not the same as native HTML controls.
- The mirror itself costs a few hundred bytes (measured below).

### HTML target (`--target html`)

Classic semantic HTML + CSS, with a tiny action runtime only when the page
uses actions. Choose it when you need native text selection, native form
controls, the smallest possible bytes, or maximum compatibility with
assistive technology. It is also the target with the strict lightweight
budgets enforced by tests.

## Architecture

```
  page.kelik
      │
      ▼
  ┌─────────┐   tokens    ┌─────────┐   AST    ┌──────────┐
  │  Lexer  │ ──────────▶ │ Parser  │ ───────▶ │ Semantic │
  └─────────┘             └─────────┘          └────┬─────┘
                                                    │ diagnostics
                                                    ▼
  ┌────────────────┐  HTML   ┌──────────────────────────────┐
  │  HTML target   │ ◀────── │           CodeGen            │
  │  (html/css/js) │         │  canvas (default) │  html    │
  └────────────────┘         └──────────────┬───────────────┘
  ┌────────────────┐                        │
  │ Canvas target  │ ◀──────────────────────┘
  │ (hybrid shell) │        one self-contained .html file
  └────────────────┘
```

Every phase reports problems as structured diagnostics (stable codes like
`KL3003`, severity, source span, and — for many errors — a machine-appliable
fix) instead of throwing. The pipeline is deterministic: compiling the same
source twice produces byte-identical output.

## Language tour

```kelik
PAGE "Hello"

HEAD
    TITLE "Hello Page"
    DESCRIPTION "My first Kelik page"
    LANGUAGE "English"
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

The essentials:

- **Blocks** open with a keyword and close with `END` (or `END HEAD`,
  `END BODY`, `END PAGE`). Mismatched ends are compile errors (KL2005).
- **Leaf commands** take one string: `H1 "…"`, `H2`, `H3`, `P`, `TEXT`,
  `ITEM`, and (v1.1) `CODE` for monospace code boxes (`\n` separates
  lines) and `CELL` for table cells. A leaf without its string is KL2004.
- **Containers** group children: `HEADER`, `NAV`, `MAIN`, `SECTION`,
  `FOOTER`, `DIV`, `LIST`, `TABLE`, `FORM`, and (v1.1) `SIDEBAR` —
  chapter navigation (`H3` headings + `LINK`s, `ACTIVE TRUE` marks the
  current chapter) that becomes a left column on wide screens and a link
  row on narrow ones — plus `ROW` for table rows (first `ROW` = header).
- **Tutorial layout (v1.1).** A `HEADER` with a style `BACKGROUND` is a
  full-width band (logo + right-aligned nav); a `SECTION` with a
  `BACKGROUND` is a note/example box; `BUTTON` accepts
  `VARIANT "dark"`. Together with `SIDEBAR`, `CODE` and `TABLE` these
  build W3Schools-style tutorial pages — see
  [`examples/tutorial.kelik`](examples/tutorial.kelik).
- **Property blocks** — `IMAGE`, `LINK`, `BUTTON`, `INPUT`, `VIDEO` — take
  `KEY "value"` / `KEY TRUE` lines. `BUTTON "text"` is the inline shorthand.
- **Strings** support `\"`, `\\` and `\n` escapes. `//` starts a comment.
- **Actions** are a closed, safe vocabulary (`OPEN_CONTACT`,
  `SUBMIT_FORM`, …) — anything else is KL3004. There is no arbitrary
  JavaScript in Kelik source.

See [`examples/`](examples/README.md) for four complete programs and
`docs/SPEC.md` for the full language specification.

## CLI reference

```
kelik compile <input.kelik> [-o output.html] [--target canvas|html] [--json]
kelik check   <input.kelik> [--json]
kelik build   [dir]
kelik ast     <input.kelik>
kelik grammar
kelik migrate <input.kelik>
kelik bench   [input.kelik]
kelik --version
kelik --help
```

Exit codes: `0` success (warnings allowed), `1` compile/read errors,
`2` usage errors (unknown command, flag, or `--target` value).

- `compile` — compile one file. Canvas target by default; `--target html`
  for HTML/CSS output. `--json` prints a machine-readable result (output
  path, diagnostics, stats) instead of the human summary.
- `check` — lex, parse and semantically check without writing output.
  `--json` prints diagnostics as a JSON array with stable codes, severities,
  positions and fixes — the form AI agents and editors should consume.
- `build` — build a project from `kelik.json` (see below).
- `ast` — print the parsed AST as JSON (including `specVersion`).
- `grammar` — print the machine-readable language definition
  (`grammar.json` content): every command, property, action and error code.
- `migrate` — check a file's `// kelik: <version>` header against the
  supported spec version and report what a migration would do.
- `bench` — compile benchmarks and output-size report.

## Project format

An optional `kelik.json` in the project directory:

```json
{
  "name": "my-site",
  "entry": "index.kelik",
  "outDir": "dist",
  "target": "canvas"
}
```

| Field    | Meaning                                  | Default            |
|----------|------------------------------------------|--------------------|
| `name`   | Project name                             | directory name     |
| `entry`  | Entry `.kelik` file                     | `main.kelik` or `index.kelik` |
| `outDir` | Output directory for `kelik build`      | `dist`             |
| `target` | `"canvas"` or `"html"`                   | `"canvas"`         |

A missing `kelik.json` is fine — defaults apply. Invalid JSON or field
types are reported as KL4001/KL4002 diagnostics.

## Lightweight output guarantees

Measured on the bundled examples (compiler `stats.bytes`, 2026-12-10):

| Example             | HTML target | Canvas target (hybrid) |
|---------------------|------------:|-----------------------:|
| `plain.kelik`      |     356 B   |               11,666 B |
| `contact.kelik`    |   1,620 B   |               12,007 B |
| `zee-developers.kelik` | 1,868 B |               12,878 B |

Gzipped (what a typical server actually sends): plain 285 B / 4,485 B,
contact 930 B / 4,609 B, zee-developers 1,053 B / 4,841 B (HTML / canvas).

How to read this honestly:

- **HTML target** is tiny because the compiler emits only what the page
  uses: CSS rules only for elements present (a plain page ships no `nav a`
  or `form input` rules), **zero JavaScript** when the page has no actions,
  system fonts, minified output, lazy-loaded images. The test suite
  enforces budgets: plain page < 600 B, the full Zee Developers page
  < 2,200 B.
- **Canvas target** pays a fixed runtime cost (~11 KB: layout, drawing,
  hit-testing, keyboard, form handling) plus the content data and the SEO
  mirror (85 B on the plain page, 448 B on the Zee Developers page —
  measured, and asserted by the test suite to stay a small part of the
  total). Content growth on top of the runtime is small: the full
  marketing page is only ~1.2 KB more than the plain page. Every canvas
  document is a single file with no external CSS/JS requests (images
  referenced by the page are the only additional requests).
- Both targets are single self-contained files. `stats` from `compile()`
  reports `bytes`, `gzipBytes` and `requests` so page weight is never a
  guess.

## Security model

Kelik output is safe by construction, not by sanitising afterwards:

- **All text is escaped** for its context — HTML text, HTML attributes,
  JS string literals, and the `</script>` breakout case inside canvas
  data. The test suite compiles adversarial strings (quotes, backslashes,
  `</script>`, `<script>alert(1)</script>`) and verifies the output.
- **Closed action vocabulary.** Buttons can only trigger known actions
  (KL3004 rejects anything else); there is no `eval`, no arbitrary script
  injection point, and no way for source text to become code.
- **URL allow-listing.** `javascript:` and other dangerous schemes are
  compile errors (KL3003); `https:`, `http:`, `mailto:`, `tel:` and
  relative URLs are allowed.
- **Input types are a closed set** (KL3008) — no `FILE` uploads or other
  surprise controls.
- **Duplicate form field ids are errors** (KL3013), so generated forms
  cannot silently collide.
- **The SEO mirror cannot cloak.** Mirror content is generated from the
  same AST the canvas draws, and tests verify every mirror string exists
  in the source program.

## For AI agents

Kelik is designed to be written, checked and improved by AI agents as
easily as by people:

- **`kelik grammar`** prints `grammar.json`: the complete machine-readable
  language definition (commands, properties, actions, input types, error
  codes) generated from the compiler's own source of truth — an agent
  never has to guess the syntax.
- **`kelik check --json`** returns structured diagnostics: stable codes
  (`KL1001`…`KL4002`), severity, exact line/column spans, and for many
  errors a `fix` with concrete text edits an agent can apply directly.
- **`kelik ast`** emits the AST as JSON with `specVersion`, and the AST
  round-trips through the source printer, so agents can transform programs
  structurally and print them back.
- **Programmatic API:** `compile(source, { target, plugins })` returns
  `{ output, html, diagnostics, ast, target, stats, bytes }` — everything
  an agent needs without shelling out. Output is **deterministic**
  (byte-identical across runs), so diffs and caches are trustworthy.
- **Plugins** let agents (and humans) extend the compiler — new checks,
  transforms and generators — through a documented plugin API with an
  example plugin; `kelik bench` measures compile speed and output size so
  improvements are proven, not claimed.
- **Agent docs:** `docs/AGENTS.md` and `llms.txt` give agents a one-screen
  language card and the full workflow (write → `check --json` → apply
  fixes → compile → verify stats). Spec versioning (`// kelik: 1.1`
  headers + `kelik migrate`) keeps agent-written code valid across
  releases.

## Milestone status

| # | Milestone | Status |
|---|-----------|--------|
| 1 | Foundation | Done |
| 2 | Specification | Done |
| 3 | Lexer | Done |
| 4 | Parser | Done |
| 5 | AST | Done |
| 6 | Semantic analysis | Done |
| 7 | Code generation (HTML target) | Done |
| 8 | CSS generation | Done |
| 9 | JS generation (action runtime) | Done |
| 10 | Canvas target (hybrid SEO) | Done |
| 11 | CLI (incl. `--target`, `--json`) | Done |
| 12 | Project format | Done |
| 13 | Agent-first layer | Implemented (grammar, fixes, AST JSON, migrate) |
| 14 | Self-improvement loop (plugins, bench) | Implemented (plugin API, bench) |
| 15 | Editor support | Not started |
| 16 | Playground | Not started |
| 17 | Testing | 148 tests, all passing |
| 18 | Security | Implemented + tested |
| 19 | Documentation | Done (this README + spec + milestones) |
| 20 | Integration | Done — build, typecheck and full suite green |
| 21 | Release | Not started |

Full per-milestone reports: [`docs/MILESTONES.md`](docs/MILESTONES.md).

## Contributing / testing

```sh
npm install
npm run build       # tsc -> dist/
npm test            # vitest run (tests/**/*.test.ts)
npm run typecheck   # tsc --noEmit
```

The test suite is organised by compiler phase:

- `tests/lexer.test.ts` — tokens, escapes, comments, positions, KL1xxx.
- `tests/parser.test.ts` — AST structure, block errors KL2xxx, recovery.
- `tests/semantic.test.ts` — KL3xxx rules (required props, URLs, actions,
  input types, duplicate ids, title warning).
- `tests/codegen.test.ts` — HTML target output, escaping, byte budgets,
  determinism, `compile()` API surface and stats.
- `tests/canvas.test.ts` — canvas shell, drawing/hit-testing/keyboard,
  script-breakout safety, hybrid SEO mirror (JSON-LD, equivalence,
  anti-cloaking, clip hiding, noscript), byte cost.
- `tests/cli.test.ts` — compile/check/build exit codes and files,
  `--target`, `--json`, `ast`, `grammar`, `migrate`, project loading.
- Agent/plugin/bench suites live alongside these (`tests/agent.test.ts`,
  `tests/plugins.test.ts`, `tests/bench.test.ts`).

Rules of the house: new language behaviour needs a spec entry, a stable
diagnostic code, and a test; output-size regressions fail the byte-budget
tests; the canvas mirror must always match the drawn content exactly.

## License

MIT
