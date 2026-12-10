# Changelog

All notable changes to Kelik are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
The language spec version (`// kelik: X.Y`) is tracked separately in
[docs/SPEC.md](docs/SPEC.md) §12.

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
