# Kelik Compiler — Milestone Reports

Per-milestone status for the Kelik compiler build. Each milestone records
what was implemented, where, how it is tested, and what remains. A
**Verified at integration** line is left for the coordinator to confirm
after the final integration run — statuses below reflect what the test
suite and the landed code showed at the time of writing (2026-12-10), not
aspirations.

**Architecture decisions recorded here:**

1. **Canvas is the primary code-generation target** (Zain, 2026-12-10).
   Compiled output contains no visible HTML/CSS content elements: a minimal
   shell hosts a `<canvas>` and generated JS draws all layout, text and
   interaction. The HTML/CSS target is retained as `--target html`.
2. **The canvas target is a hybrid document that must rank on Google**
   (Zain, 2026-12-10): canvas visual layer + visually-hidden semantic
   mirror (clip technique, never `display:none`) with identical content,
   JSON-LD `WebPage` data, title/meta from `HEAD`, canvas
   `role="img"` + `aria-label` + `aria-describedby`, keyboard focus
   support, and a `<noscript>` fallback that un-hides the mirror. The
   mirror must match the visible canvas content exactly — an accessibility
   pattern, never cloaking. Trade-offs accepted: canvas JS is larger than
   HTML output, drawn text is not selectable, accessibility is strong but
   not native.
3. **Agent-first** (Zain, 2026-12-10): Kelik must be easy for AI agents
   to use and modernise themselves with — machine-readable grammar,
   structured JSON diagnostics with fix suggestions, AST-as-JSON with a
   round-tripping source printer, deterministic output, a programmatic
   `compile()` API with stats, agent docs (`docs/AGENTS.md`, `llms.txt`),
   spec versioning with `migrate`, and a plugin + bench self-improvement
   loop.

---

## Milestone 1 — Foundation

- **Status:** Done
- **Implemented:** TypeScript ESM project (`package.json`, `tsconfig.json`
  with `src/**` only, strict mode), package metadata (`kelik` 1.0.0,
  bin `dist/cli.js`), shared diagnostics module with spans and
  compiler-style formatting.
- **Files:** `package.json`, `tsconfig.json`, `src/diagnostics.ts`,
  `src/index.ts`, `vitest.config.ts`
- **Tests:** Exercised by every suite (diagnostic shape asserted across
  lexer/parser/semantic tests).
- **Results:** Project installs and typechecks as part of the suite runs.
- **Known bugs:** None known.
- **Remaining:** —
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 2 — Specification

- **Status:** Done
- **Implemented:** Language specification (lexical rules, grammar, block
  structure, property blocks, actions, error-code catalogue KL1xxx–KL4xxx)
  that the lexer/parser/semantic contracts were built against.
- **Files:** `docs/SPEC.md` (spec lane), error-code contracts in
  `src/diagnostics.ts`
- **Tests:** All phase tests are written against the spec's codes and
  grammar.
- **Results:** Spec and implementation agree on the tested surface.
- **Known bugs:** None known.
- **Remaining:** Keep spec and `grammar.json` (Milestone 13) in sync.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 3 — Lexer

- **Status:** Done
- **Implemented:** `tokenize(source)` producing Keyword/String/Boolean/
  Identifier/Newline/EOF tokens with 1-based spans; `\"`, `\\`, `\n`
  string escapes resolved in token values; `//` comments stripped;
  KL1001 unterminated string, KL1002 unexpected character.
- **Files:** `src/lexer.ts`, `src/tokens.ts`
- **Tests:** `tests/lexer.test.ts` (11 tests) — small-program token stream,
  escapes, comments, error codes, line-3 positions.
- **Results:** 11/11 passing in suite runs on 2026-12-10.
- **Known bugs:** None known.
- **Remaining:** —
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 4 — Parser

- **Status:** Done
- **Implemented:** `parse(source)` building the AST with error recovery
  (multiple diagnostics per file, partial AST still returned); KL2001
  expected/found, KL2002 unclosed block, KL2003 unexpected END, KL2004
  missing string, KL2005 END mismatch.
- **Files:** `src/parser.ts`
- **Tests:** `tests/parser.test.ts` (16 tests) — zee example structure,
  inline vs block BUTTON, FORM/INPUTs, all KL2xxx cases, recovery.
- **Results:** 16/16 passing in suite runs on 2026-12-10.
- **Known bugs:** None known.
- **Remaining:** —
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 5 — AST

- **Status:** Done
- **Implemented:** Typed AST (`ProgramNode` with `specVersion`, `PageNode`,
  Head/Style/Body nodes, Leaf/Container/PropBlock/Form nodes), every node
  carrying a `SourceSpan`; `getProp` and `walkBody` helpers.
- **Files:** `src/ast.ts`
- **Tests:** Asserted structurally by `tests/parser.test.ts` and consumed
  by semantic/codegen/canvas tests.
- **Results:** AST shape stable across all suites.
- **Known bugs:** None known.
- **Remaining:** AST-as-JSON + printer round-trip tracked in Milestone 13.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 6 — Semantic analysis

- **Status:** Done
- **Implemented:** `analyze(ast)` — KL3002 missing required prop, KL3003
  invalid/dangerous URL, KL3004 invalid action, KL3008 invalid input type,
  KL3013 duplicate generated input id (slug collision), missing TITLE as a
  warning (KL3009), plus the wider KL3xxx catalogue.
- **Files:** `src/semantic.ts`
- **Tests:** `tests/semantic.test.ts` (16 tests) — each rule above, valid
  examples produce no errors.
- **Results:** 16/16 passing in suite runs on 2026-12-10.
- **Known bugs:** None known.
- **Remaining:** Fix suggestions on diagnostics tracked in Milestone 13.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 7 — Code generation (HTML target)

- **Status:** Done
- **Implemented:** `generate(ast, "html")` and `compile(source,
  { target: "html" })` producing semantic HTML with escaped text/attributes,
  `data-kelik-action` buttons, lazy-loaded images, required form inputs,
  `type="submit"` handling.
- **Files:** `src/codegen/index.ts`, `src/codegen/html.ts`,
  `src/compiler.ts`
- **Tests:** `tests/codegen.test.ts` — titles/headings/lists, escaping,
  byte budgets.
- **Results:** Measured output: plain 356 B, contact 1,620 B,
  zee-developers 1,868 B (budgets < 600 B / < 2,200 B enforced by tests).
- **Known bugs:** None known.
- **Remaining:** —
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 8 — CSS generation

- **Status:** Done
- **Implemented:** Only-needed CSS: base rules emitted per element kinds
  actually used (no `nav a` / `form input` rules on pages without nav or
  forms), STYLE globals and per-element rules compiled, output minified.
- **Files:** `src/codegen/css.ts`
- **Tests:** CSS assertions in `tests/codegen.test.ts` (plain page excludes
  nav/form rules; contact page includes form rules).
- **Results:** Passing in suite runs on 2026-12-10.
- **Known bugs:** None known.
- **Remaining:** —
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 9 — JS generation (action runtime, HTML target)

- **Status:** Done
- **Implemented:** `generateJs(ast)` emitting the action runtime only when
  the page uses actions; returns `""` for action-free pages (plain page
  ships zero JS).
- **Files:** `src/codegen/js.ts`
- **Tests:** `tests/codegen.test.ts` — empty JS for plain AST, non-empty
  for the zee example, no `<script>` in plain HTML output.
- **Results:** Passing in suite runs on 2026-12-10.
- **Known bugs:** None known.
- **Remaining:** —
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 10 — Canvas target (hybrid SEO document)

- **Status:** Done
- **Implemented:** `generateCanvas(ast)` and canvas as the default target
  of `generate`/`compile`/CLI. Minimal shell + `<canvas>`; generated JS
  performs layout, `fillText` drawing, hit-testing with pointer cursor,
  scrolling, form input handling with required-field validation, and
  keyboard support (Tab/Enter, focus ring via `strokeRect`). Hybrid SEO
  layer: `.kelik-mirror` visually-hidden semantic duplicate (clip technique,
  never `display:none`), JSON-LD `WebPage`, title/meta from HEAD, canvas
  `role="img"` + `aria-label` + `aria-describedby="kelik-text"` +
  `tabindex="0"`, `<noscript>` un-hiding the mirror. String data is
  escaped so `</script>` can never break out of the script block.
  Architecture decisions 1–2 above were made under this milestone.
- **Files:** `src/codegen/canvas.ts`, `src/codegen/index.ts`,
  `src/compiler.ts`
- **Tests:** `tests/canvas.test.ts` — shell shape (no visible content
  elements, no content-styling CSS), drawing/hit-testing/cursor/keyboard,
  script-breakout escaping, form drawing + required validation, JSON-LD
  validity, mirror equivalence vs AST strings, anti-cloaking (every mirror
  string from the source program), clip-not-`display:none`, accessibility
  attributes, noscript, JS parse validity, mirror byte cost.
- **Results:** `tests/canvas.test.ts` 36/36 passing in the final
  2026-12-10 full run (148/148 across the repo). Measured canvas sizes:
  plain 11,666 B (mirror 85 B, gzip 4,485 B), contact 12,007 B (mirror
  129 B, gzip 4,609 B), zee-developers 12,878 B (mirror 448 B, gzip
  4,841 B). Fixed runtime ≈ 11 KB.
- **Known bugs:** None known.
- **Remaining:** Coordinator sign-off.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 11 — CLI

- **Status:** Done
- **Implemented:** `main(argv)` returning exit codes (0 success, 1 errors,
  2 usage). Commands: `compile` (canvas default, `--target canvas|html`,
  `-o`, `--json`), `check` (`--json`), `build`, `ast`, `grammar`,
  `migrate`, `bench`, `--version`, `--help`. `--target bogus` is a usage
  error (exit 2). Diagnostics printed in compiler format or JSON.
- **Files:** `src/cli.ts`
- **Tests:** `tests/cli.test.ts` (23 tests) — compile/check/build file +
  exit-code behaviour in temp dirs, `--target` selection and rejection,
  `--json` diagnostics, `ast`/`grammar`/`migrate` agent commands, project
  loading.
- **Results:** 23/23 passing in the final 2026-12-10 full run, including
  `migrate` exit 0 for `// kelik: 1.0` and exit 1 for `// kelik: 0.9`.
- **Known bugs:** None known.
- **Remaining:** Coordinator sign-off.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 12 — Project format

- **Status:** Done
- **Implemented:** `loadProject(dir)` reading `kelik.json` (`name`,
  `entry`, `outDir`, optional `target` defaulting to `"canvas"`), sensible
  defaults when the file is missing, KL4001/KL4002 diagnostics for invalid
  files. `kelik build` compiles the entry into `outDir` honouring the
  project target.
- **Files:** `src/project.ts`, `src/cli.ts`
- **Tests:** Project tests in `tests/cli.test.ts` (field loading, `target`
  loading, build output location and target).
- **Results:** Passing in suite runs on 2026-12-10 (build-target test
  pending the integration re-run).
- **Known bugs:** None known.
- **Remaining:** —
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 13 — Agent-first layer

- **Status:** Done
- **Implemented (per contracts):** `grammar.json` generated from the
  analyzer's source of truth and printed by `kelik grammar`; structured
  JSON diagnostics with stable codes and `fix` edits
  (`{ description, edits: [{ line, column, endLine, endColumn, newText }] }`);
  AST-as-JSON (`kelik ast`, `specVersion: "1.0"`) with a source printer
  round-trip; deterministic byte-identical output; `compile()` API
  returning `{ output, html, diagnostics, ast, target, stats: { bytes,
  gzipBytes, requests }, bytes }`; spec versioning via `// kelik: 1.0`
  headers and `kelik migrate`; agent docs (`docs/AGENTS.md`, `llms.txt`,
  one-screen language card).
- **Files:** `src/compiler.ts`, `src/cli.ts`, `src/grammar.ts`,
  `src/printer.ts`, `src/fixes.ts`, `docs/AGENTS.md`, `llms.txt`
- **Tests:** This lane's determinism + API-surface tests in
  `tests/codegen.test.ts` and `check --json` / `compile --json` / `ast` /
  `grammar` / `migrate` tests in `tests/cli.test.ts`, all passing in the
  final run. (`tests/agent.test.ts` from the agent lane had not landed at
  the time of the final run; grammar/printer/fix behaviour is covered
  indirectly through the CLI and API tests above.)
- **Results:** `compile()` returns `output`, `ast` with
  `specVersion: "1.0"`, and `stats` with `gzipBytes < bytes` on the zee
  example (4,841 B gzip vs 12,878 B canvas); determinism verified for both
  targets.
- **Known bugs:** None known. Note: the parser currently returns
  `declaredVersion: null` (stopgap) and `migrate` falls back to scanning
  the header comment — behaviour is correct, the stopgap should be
  replaced by real parser support.
- **Remaining:** Coordinator sign-off; land `tests/agent.test.ts` if the
  agent lane still plans it; replace the `declaredVersion` stopgap.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 14 — Self-improvement loop (plugins + bench)

- **Status:** Done
- **Implemented (per contracts):** Plugin API accepted by
  `compile(source, { plugins })` with an example plugin; `kelik bench`
  reporting compile timings and output sizes; agent-loop documentation
  describing the write → check → fix → compile → bench cycle.
- **Files:** `src/plugins.ts`, `src/bench.ts`, `docs/AGENTS.md`
- **Tests:** `tests/plugins.test.ts` (17 tests), `tests/bench.test.ts`
  (5 tests) — owning lanes, passing in the final run.
- **Results:** Modules landed during the 2026-12-10 integration; the
  final full run (148/148) includes both suites green. (Mid-integration,
  `src/compiler.ts` briefly imported `./plugins.js` before the module
  landed, temporarily blocking three suites from loading — resolved when
  the module landed; recorded here as an integration-ordering lesson.)
- **Known bugs:** None known.
- **Remaining:** Coordinator sign-off; record headline bench numbers here
  from `kelik bench` at release time.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 15 — Editor support

- **Status:** Not started
- **Implemented:** Nothing yet. The foundations exist (spans on every
  token/node, structured diagnostics with fixes, AST JSON) for a future
  language server / editor extension.
- **Files:** —
- **Tests:** —
- **Results:** —
- **Known bugs:** —
- **Remaining:** Language server, syntax highlighting grammar, editor
  extension packaging.
- **Verified at integration:** ☐

## Milestone 16 — Playground

- **Status:** Not started (in this repo)
- **Implemented:** Nothing in the compiler repo. A separate Kelik Studio
  space (editor + live preview + download) exists outside this repo and
  currently runs the earlier translator; swapping in this compiler is
  planned.
- **Files:** —
- **Tests:** —
- **Results:** —
- **Known bugs:** —
- **Remaining:** Embed `compile()` in the Studio space; page-weight and
  diagnostics panels driven by `stats` and `--json` diagnostics.
- **Verified at integration:** ☐

## Milestone 17 — Testing

- **Status:** Done (176/176 passing)
- **Implemented:** Vitest suite (node environment, `tests/**/*.test.ts`)
  written against the phase contracts: lexer, parser, semantic, HTML
  codegen, canvas (incl. hybrid SEO), CLI + project, plus agent/plugin/
  bench suites from their lanes. Byte budgets enforced for the HTML
  target; canvas byte cost recorded without a tight budget; determinism
  and API-surface tests included.
- **Files:** `vitest.config.ts`, `tests/lexer.test.ts`,
  `tests/parser.test.ts`, `tests/semantic.test.ts`,
  `tests/codegen.test.ts`, `tests/canvas.test.ts`, `tests/cli.test.ts`
  (+ agent-lane suites)
- **Tests:** 126 tests in this lane's six files (lexer 11, parser 16,
  semantic 16, codegen 24, canvas 36, cli 23) plus 22 from the
  plugins/bench lanes — 148 total.
- **Results:** Final run 2026-12-10: **148/148 passing**, with
  `npm run build` and `npm run typecheck` also green. Earlier runs caught
  and fixed two test-side bugs (script extraction now skips the JSON-LD
  block; the `</script>` count accounts for both script elements) and
  confirmed the `//` comment syntax against the lexer.
- **Known bugs:** None known.
- **Remaining:** Coordinator sign-off; add `tests/agent.test.ts` coverage
  if the agent lane lands it.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 18 — Security

- **Status:** Implemented + tested
- **Implemented:** Context-correct escaping everywhere (HTML text,
  attributes, JS string literals, `</script>` breakout in canvas data);
  closed action vocabulary (KL3004); URL scheme allow-listing (KL3003);
  closed input-type set (KL3008); duplicate input-id rejection (KL3013);
  mirror anti-cloaking guarantee (mirror generated from the same AST,
  test-verified against source strings); no `eval` in shipped code
  (`new Function` appears only in tests, parse-only).
- **Files:** `src/codegen/html.ts`, `src/codegen/canvas.ts`,
  `src/semantic.ts`
- **Tests:** Escaping suites in `tests/codegen.test.ts` and
  `tests/canvas.test.ts`; rule tests in `tests/semantic.test.ts`.
- **Results:** Passing in the 2026-12-10 runs described above.
- **Known bugs:** None known.
- **Remaining:** Fuzzing pass over the lexer/parser recommended before
  release.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 19 — Documentation

- **Status:** Done
- **Implemented:** Project README (targets, hybrid SEO explanation,
  architecture, language tour, CLI reference, project format, measured
  byte sizes, security model, agent section, milestone table);
  `examples/README.md`; this milestone report; language spec and agent
  docs from their lanes.
- **Files:** `README.md`, `examples/README.md`, `docs/MILESTONES.md`,
  `docs/SPEC.md`, `docs/AGENTS.md`, `llms.txt`
- **Tests:** Examples referenced by docs are compiled by the test suite,
  so documented examples cannot silently rot.
- **Results:** Docs written against the landed contracts and measured
  output sizes.
- **Known bugs:** None known. Byte-size tables refreshed at integration
  (2026-12-10) from `kelik bench`.
- **Remaining:** Keep README milestone table in sync with this file as
  milestones advance.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 20 — Integration

- **Status:** Done
- **Implemented:** Phase modules wired through `src/compiler.ts`
  (`compile()` with target/plugins/stats), public API in `src/index.ts`,
  CLI over the same pipeline.
- **Files:** `src/compiler.ts`, `src/index.ts`, `src/cli.ts`
- **Tests:** Whole suite (`npm test`) is the integration gate.
- **Results:** 2026-12-10: `npm run build` ✅, `npm run typecheck` ✅,
  `npx vitest run` 176/176 ✅ across 9 test files (post-rename, 2026-12-10).
  Measured byte sizes in the README refreshed from `kelik bench` after this run.
- **Known bugs:** None known. The parser `declaredVersion` stopgap and
  `tests/agent.test.ts` both landed before final integration.
- **Remaining:** Nothing for this milestone. Release (Milestone 21) is next.
- **Verified at integration:** ☑ 2026-12-10 — coordinator: build clean, 176/176 tests, CLI e2e verified

## Milestone 21 — Release

- **Status:** Prepared (2.0.0), publish pending Zain's step
- **Implemented:** npm release prep at 2.0.0: `files` whitelist,
  LICENSE (MIT), homepage/repository metadata, `prepack` build,
  `RELEASE.md` checklist ending in the exact publish command.
  `npm pack` verified (175.8 kB, 73 files); packed CLI smoke-tested
  from the tarball (`--version`, compile + verify). Registry name
  `kelik` returned 404 at prep time (apparently available).
- **Files:** `package.json`, `LICENSE`, `RELEASE.md`
- **Tests:** Release gate = full suite green (264 tests at 2.0.0).
- **Results:** Tarball contents match the whitelist; no publish yet.
- **Known bugs:** —
- **Remaining:** `npm login && npm publish` (Zain), Studio compiler
  swap, announcement.
- **Verified at integration:** ☑ 2026-12-10 — pack + tarball CLI verified; publish outstanding

## Milestone 0 — External-review fixes (2.0.0, 2026-12-10)

Ordered after an external review criticised Kelik's defaults and
positioning. Supersedes the canvas-default parts of Milestones
10–12 above (historical reports kept as written).

- **Status:** Done
- **Implemented:**
  - FIX 1 — `html` is the default target; `HEAD TARGET` pins a
    page's target; CLI/project target overrides; invalid TARGET =
    KL3024 with fix. Breaking → spec 2.0 / compiler 2.0.0 (§12).
    1.x files still compile; `kelik migrate` + KL3016 report the
    default change. Tutorial example pins `TARGET "canvas"`.
  - FIX 2 — Canvas accessibility: compile-time reading-order focus
    indices, runtime hit sorting, multi-ring focus outline,
    Enter/Space activation, Tab exit to the Reader view button;
    landmark mirror (header/nav/main/footer/aside, real form
    controls); Reader view rendering the single mirror visibly.
    Screenshots: `docs/screenshots/reader-view.png`, `focus.png`.
  - FIX 3 — Honest positioning: README leads with agent-safety;
    "What Kelik is not"; SEO section claims indexability only,
    ranking equivalence under measurement; proof wording states
    machine-verifiability, not a Google guarantee.
  - FIX 4 — VS Code extension (`editors/vscode/`): TextMate grammar
    generated from `grammar.json`, snippets, `kelik check --json`
    diagnostics; compiles clean.
  - FIX 5 — npm prep (above, Milestone 21).
  - FIX 6 — Showcase driving-school site + hand-written equivalent
    (`docs/SHOWCASE.md` with measured numbers) and SEO-test pair
    with Search Console protocol (`examples/seo-test/`).
- **Tests:** 264 passing (228 before): +target selection, focus
  order, Reader view, showcase, SEO-pair mirror equivalence,
  VS Code grammar coverage.
- **Results:** Plain page: HTML 1,409 B (unchanged apart from proof
  version fields), canvas 13,599 → 16,675 B (Reader view 2,332 B +
  landmarks/focus, reported in `parts`). Showcase: 474 Kelik lines
  vs 480 HTML/CSS/JS lines; first page 4,096 B single-file vs
  7,258 B three-file; 3 KL3004 diagnostics caught and fixed.
- **Known bugs:** Canvas-mode form fields remain drawn controls
  (no IME/mobile keyboard; Reader view exposes real inputs). No
  includes/templates — multi-page sites repeat shared chrome.
- **Remaining:** SEO measurement run (deploy seo-test pair);
  tutorial site sources need `TARGET "canvas"` before recompiling
  under 2.0; npm publish (Zain).
- **Verified at integration:** ☑ 2026-12-10 — build, typecheck, 264/264 tests, pack + verify green

## Milestone 2 — Click-to-Edit visual round-trip (2.1.0, 2026-12-10)

Second of the four novelty features approved 2026-12-10 (after the
budget contract + proof badge, spec 1.2). Additive minor per SPEC
§12: spec 2.1 / compiler 2.1.0.

- **Status:** Done
- **Implemented:**
  - Edit mode: `kelik compile page.kelik --edit` (or `HEAD EDIT
    TRUE`, or API `edit: true`) emits `page.edit.html`, an editable
    canvas page. Editing is a canvas feature, so edit mode selects
    the canvas target and overrides `TARGET "html"` /
    `--target html` with a printed note (API `editNote`).
    `kelik check --edit` measures budgets on the edit output;
    `kelik build` writes `<name>.edit.html` for EDIT TRUE pages.
  - Source spans: AST gains `textSpan` (leaf + inline BUTTON
    literals) and prop `valueSpan`; edit scenes register a span
    (offsets + line/col of the string literal) per text-bearing
    element (H1–H3/P/TEXT/ITEM/CODE/CELL, LINK/BUTTON text,
    sidebar links) with box ids in reading order. The edit page
    embeds the original source + span map (`var ED=`).
  - Runtime: click a text region → inline textarea over the canvas
    box (Enter/blur commits, Esc cancels, Shift+Enter newline);
    commit patches the scene, replaces the span's literal in the
    embedded source (shared `src/edit.ts` logic; the emitted JS
    helpers are test-asserted behaviour-identical), shifts later
    spans, re-layouts and redraws. Fixed toolbar (top-right):
    Save .kelik / Copy source / Reset + dirty indicator, tooltip
    stating text-only v1. Tab traverses interactive + editable
    regions interleaved in reading order (Milestone 0 order
    preserved for interactive elements); Enter/Space on focused
    text opens its editor. `#edit=<boxid>` opens an editor on
    load. The edit runtime is emitted only in edit mode.
  - Proof/budget: edit pages verify unedited (`kelik verify`
    PASS); post-edit proof staleness is documented (recompile the
    saved source). Budgets count the edit runtime as the
    `edit-runtime` part (9,237 B plain page; 13,985 B on
    edit-demo, incl. embedded source/span map); KL3022 names it.
  - Non-edit output is byte-identical to 2.0 apart from proof
    version fields + proof convergence pad — proven by golden
    hashes captured from the 2.0.0 compiler in
    `tests/edit-mode.test.ts`.
- **Files:** `src/edit.ts` (new), `src/ast.ts`, `src/parser.ts`,
  `src/tokens.ts`, `src/grammar.ts`, `src/codegen/canvas.ts`,
  `src/codegen/index.ts`, `src/compiler.ts`, `src/cli.ts`,
  `src/index.ts`, `src/printer.ts`, `examples/edit-demo.kelik`,
  `docs/screenshots/edit-mode.png`, SPEC §7.1.9 + §7.3/§7.5/§9.29,
  README, `docs/AGENTS.md`, `llms.txt`, CHANGELOG [2.1.0],
  regenerated `grammar.json` + TextMate grammar.
- **Tests:** `tests/edit-mode.test.ts` (20 tests): span mapping
  per element kind (literal unescapes to element text, line/col
  agree), simulated edits (check-clean, recompile contains new
  text), sequential-edit span shifting, escaping round-trip
  (quotes/backslash/newline/unicode), emitted-JS vs TS helper
  equivalence, EDIT TRUE, `--edit` + TARGET html override note,
  2.0 golden hashes (html + canvas), verify PASS on edit pages,
  KL3022 naming `edit-runtime`, CLI naming/JSON/notes. Suite:
  284/284 (was 264). Runtime also driven in headless Chromium
  via CDP: open/edit/commit (with quotes), cell edit after span
  shift, Esc discard, Reset, Tab+Enter opens editor, saved
  source recompiles and verifies.
- **Results:** `examples/edit-demo.kelik --edit` → 35,593 B
  (gzip 11,569 B), verify PASS; screenshot shows toolbar + open
  heading editor. Plain page edit compile: 25,932 B vs 16,655 B
  canvas (edit-runtime part 9,237 B).
- **Known bugs:** None known. Known limits (documented in SPEC
  §7.1.9): text-only editing; mirror/Reader view show pre-edit
  text after in-browser edits until recompile; edit pages embed
  full source (authoring artifacts, not production pages);
  elements without a source literal (URL-default links, badge,
  form titles/labels, plugin-drawn text) are not editable.
- **Remaining:** EXPLAIN mode and voice authoring (novelty
  features 3–4); structural editing (add/remove blocks) is
  future work if wanted.
- **Verified at integration:** ☐ — coordinator to confirm
- **Verified at integration:** ☐ — coordinator to confirm

## Milestone 5 — Layout parity (3.0.0, 2026-12-10)

Zain's verdict on the first WH Driving School Kelik rebuild — "not
pixel perfect" — made layout parity the milestone, with the WH
rebuild as the acceptance test ("same wh wala design pixel
perfect"). Major per SPEC §12: spec 3.0 / compiler 3.0.0 (rendering
defaults changed).

- **Status:** Done
- **Implemented:**
  - Full-bleed bands: page-flow HEADER/SECTION/FOOTER with
    BACKGROUND/BACKGROUNDIMAGE span the viewport, content in the
    STYLE WIDTH column (default 860px, 480–1600px); MAIN
    transparent; nested bands inset (DIV = old look). Both targets.
  - COLUMNS (2–4 DIV/SECTION, equal widths, GAP, stack <760px),
    CAROUSEL/SLIDE (arrows/dots/5s auto-advance pausing on
    hover/focus, HEIGHT cover, VISIBLE 1–4), container instance
    style props, HEADER STICKY, BACKGROUNDIMAGE+OVERLAY+BGALT
    heroes, SECTION/DIV padding/margins/radius/border/SHADOW
    presets, heading letter-spacing/transform/margins + responsive
    scaling, IMAGE RADIUS/POSITION + HEIGHT cover, BUTTON
    outline/pill + WIDTH "full", LINK pill CTAs, linear-gradient
    backgrounds.
  - Diagnostics KL3025 (layout placement), KL3026 (invalid sizes,
    fixes), KL3027 (hero without BGALT); KL3016/migrate 2.x→3.0
    guidance; proof counts slides/hero images and ignores
    aria-hidden control glyphs. Canvas runtime chunks are
    feature-gated (plain canvas 18,647 B vs 16,655 B pre-3.0).
  - WH Driving School acceptance rebuild in
    ~/workspace/wh-driving-kelik (canvas + html, comparison
    screenshots at 1300px/390px) — see its compare/ folder and the
    milestone report for the honest remaining differences.
- **Files:** src/grammar.ts, src/ast.ts, src/tokens.ts,
  src/parser.ts, src/printer.ts, src/semantic.ts,
  src/codegen/{canvas,html,css,js}.ts, src/explain.ts,
  src/proof.ts, src/verify.ts, src/cli.ts, src/index.ts,
  examples/layout.kelik (new), tests/layout.test.ts (new), SPEC
  §3.2/§4/§5/§6/§7/§8/§9/§12, README layout section, AGENTS.md,
  llms.txt, CHANGELOG [3.0.0], regenerated grammar.json + TextMate.
- **Tests:** tests/layout.test.ts (26). Suite: 387/387 (was 360).
  Goldens recaptured at 3.0 (documented visual breaking change).
- **Known limits:** equal-width columns only; no hamburger or
  fixed mobile call-bar construct; single-colour headings (no
  inline accent spans); system-font metrics (Arial Narrow →
  Arial/system-ui); no backdrop blur or text-stroke outlines;
  canvas inputs still lack mobile virtual keyboards.
- **Remaining:** parent visual comparison + WH redeploy; Kelik
  Studio (Playground) still not started.
- **Verified at integration:** ☐ — coordinator to confirm

## Milestone 3 — EXPLAIN mode + i18n mechanism (2.2.0, 2026-12-10)

Third of the four novelty features approved 2026-12-10. Additive
minor per SPEC §12: spec 2.2 / compiler 2.2.0. Kelik is a world
project — English complete, Urdu a stub locale proving the i18n
mechanism.

- **Status:** Done
- **Implemented:**
  - `kelik explain <file> [--target] [--lang] [--json]`: plain-
    English walkthrough — page summary (title, description,
    target + why, budget status or both targets' sizes, reading
    time), one sentence per top-level block, H1→H2→H3 outline,
    forms inventory, links inventory (internal/external,
    duplicate + empty-text flagged), style summary with proof
    contrast ratios, accessibility/SEO checks, ≤5 suggestions
    derived only from failed checks (each with the fixing Kelik
    snippet), diagnostics with "what to do" guidance. Best-effort
    on broken files (recovered AST; exit 0 when a PAGE could be
    read). JSON schema documented in SPEC §13.2, deterministic.
  - i18n: catalogs in `src/i18n/` keyed by KL codes + `explain.*`
    strings; en complete, ur stub (headings + 6 diagnostics).
    `--lang` on check/compile/explain; unknown lang = usage error
    listing available. Fallback to English marked additively in
    JSON (`lang`/`fallback`); codes/spans/fixes never localised.
    API: `explain()`, `renderExplainText()`,
    `compile(source, { lang })`, `localizeDiagnostic()`.
  - No new commands/props/codes: grammar.json changes only in
    specVersion; output unchanged apart from proof version fields
    (2.0 golden hashes still pass with the version swap updated).
- **Files:** `src/explain.ts` (new), `src/i18n/{en,ur,index}.ts`
  (new), `src/cli.ts`, `src/compiler.ts`, `src/diagnostics.ts`,
  `src/grammar.ts`, `src/index.ts`, SPEC §13.1/§13.2 + §8/§12,
  README (EXPLAIN section with real sample output), AGENTS.md,
  llms.txt, CHANGELOG [2.2.0], regenerated grammar.json +
  TextMate grammar.
- **Tests:** `tests/explain.test.ts` (22) + `tests/i18n.test.ts`
  (17). Suite: 323/323 (was 284). One pre-existing budget test
  adjusted: under 2.2.0 the demo page's html output has no exact
  bytes-equals-budget fixed point (gzip convergence padding at
  exactly 1,414 B); the exact-budget search now runs on canvas
  with html boundary semantics asserted separately.
- **Known limits:** Urdu covers headings + common diagnostics
  only; explain body prose falls back to English in ur. Reading
  time is a words÷200 estimate. Suggestions are capped at five
  and ordered by severity.
- **Remaining:** Voice authoring (novelty feature 4); fuller Urdu
  catalog if wanted.
- **Verified at integration:** ☐ — coordinator to confirm

## Milestone 4 — Voice authoring (2.3.0, 2026-12-10)

Fourth of the four novelty features approved 2026-12-10. Additive
minor per SPEC §12: spec 2.3 / compiler 2.3.0. Answers Zain's
questions directly: Kelik listens in Studio (microphone contract
defined; Studio itself not built), commands work today offline,
and free-form "make a website like this" is the agent path.

- **Status:** Done
- **Implemented:**
  - `kelik voice --transcript <file|-> [-o] [--stdout] [--json]`:
    deterministic rule-based transcript parser (no LLM) —
    page/description, headings (H1→H2, big/small), paragraphs,
    buttons (dark variant), links (both orders, spoken URLs,
    allowlist enforced), lists (grouping + whole-list), images
    (alt text required, helpful skip), contact form + inferred
    form fields (unique NAMEs), sections, tables/rows, style
    colours (documented CSS hex map + literal hex, contrast-safe
    button text), TARGET, BUDGET (digits/English/Zarvik numbers).
    Partial success: skipped lines reported with line, reason and
    closest understood command; generated source checked
    internally. Exit 0 clean / 1 partial-or-check-failed / 2 usage.
  - Zarvik aliases from Guide v1.0 only (keli/zena/bera/miri/
    lumi/vidi + number words), each cited in docs/VOICE.md —
    including the keli "to learn" (guide §6) vs "create/build"
    (Kelik naming) discrepancy, flagged for Guide v1.1. English
    primary; no invented words.
  - API `voiceToKelik()` → { source, diagnostics, skipped, ok,
    partial, commands, title }; KV#### voice diagnostics.
  - docs/VOICE.md: three paths (command transcripts; Studio
    microphone contract — final-results-only, JSON error shape,
    browser availability + typing fallback; free-form agent
    intent with worked example). SPEC §13.3 normative.
  - No new commands/props/KL codes: grammar.json changes only in
    specVersion; output unchanged apart from proof version fields
    (2.0 golden hashes pass with the version swap updated).
- **Files:** `src/voice.ts` (new), `src/cli.ts`, `src/index.ts`,
  `src/grammar.ts`, `tests/voice.test.ts` (new),
  `examples/voice-demo.{txt,kelik}` (new), docs/VOICE.md (new),
  SPEC §13.3 + §12, README voice section, AGENTS.md, llms.txt,
  CHANGELOG [2.3.0], regenerated grammar.json + TextMate grammar.
- **Tests:** `tests/voice.test.ts` (37). Suite: 360/360 (was 323).
- **Known limits:** the parser understands commands, not
  free-form descriptions (agent path); speech-to-text is out of
  scope (Studio/browser supplies transcripts; recognition
  quality varies by browser/accent); sentence-final punctuation
  is stripped from payloads; a form field after a completed
  contact form starts a new form; heading order is the speaker's
  responsibility (H3 before H1 compiles, explain flags it).
- **Remaining:** Kelik Studio microphone UI (contract ready);
  fuller Urdu catalog if wanted.
- **Verified at integration:** ☐ — coordinator to confirm
