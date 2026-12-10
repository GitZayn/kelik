# Contributing to Kelik

Kelik grows two ways: **plugins** (new `plugin:NAME` commands, no
compiler change) and **core commands** (part of the versioned language).
Plugins are the fast path and the proving ground; core is where proven
commands land. This document covers both, plus the rules every change
must follow. Agents: this process is written for you too — follow it
exactly and your proposals are reviewable like anyone else's.

## Start with a plugin

Before proposing a core command, prototype it as a plugin
(`examples/plugins/README.md` is the guide; `testimonial.js` the
template). A plugin command:

- works today, in any project that registers it (`kelik.json` →
  `"plugins": ["./plugins/yours.js"]`);
- appears in `grammar.json` automatically, so agents discover it;
- carries its own domain checks via `check()`;
- proves (or disproves) its value on real pages, with bench numbers.

Propose core promotion when the command is broadly useful across
projects, its props have stabilized, and the `plugin:` prefix is the
only thing left to remove. A core proposal that skips the plugin stage
needs a strong reason (e.g. the command needs parser support a plugin
cannot express).

## Proposing a core command

A proposal is a short document (issue or PR description) with:

1. **Name and form** — e.g. `QUOTE` (block), with example source.
2. **Props** — name, type (`string` | `boolean`), required?, allowed
   values, one-line description each.
3. **Rendering** — what it becomes on the HTML target and what canvas
   ops/scene it produces. Both targets, always. The canvas mirror must
   carry the same strings the canvas draws (anti-cloaking rule).
4. **Checks** — semantic rules beyond the prop specs, with proposed
   diagnostic codes (next free `KL3xxx`; codes are never reused).
5. **Evidence** — the plugin prototype and where it was used, or the
   agent failure logs (`KL3015` hits) showing demand.
6. **Weight** — bench impact: bytes/gzip/requests before and after on
   the bundled examples.

## Implementing a core command

Touch every layer — a command that works on one target only is not done:

1. **`src/grammar.ts`** — add the `CommandSpec` (name, kind, props,
   description, example). This is the source of truth `grammar.json` is
   built from; agents plan from it.
2. **`src/lexer.ts` / `src/tokens.ts`** — only if the command introduces
   a new keyword: add it to `KEYWORDS`. Reuse existing token shapes
   where possible.
3. **`src/ast.ts`** — add a node kind (or reuse `LeafNode` /
   `ContainerNode` / `PropBlockNode` when the shape fits). Every node
   carries a `SourceSpan`.
4. **`src/parser.ts`** — parse the command; recover from errors by
   skipping to the next line, never throw. `KL2xxx` for syntax problems.
5. **`src/semantic.ts`** — enforce required props (`KL3002`), unknown
   props (`KL3006` warning), value kinds (`KL3010`), plus the
   command's own rules. Attach a `fix` when the repair is mechanical.
6. **`src/codegen/html.ts`** — render semantic HTML; escape **all** user
   text (`escapeHtml` / `escapeAttr`); emit only the CSS the page needs
   (`src/codegen/css.ts`).
7. **`src/codegen/canvas.ts`** — add the scene node + layout + mirror
   rendering. Mirror strings must be identical to drawn strings. All
   embedded data goes through the JSON escaper; no `eval`, no raw user
   text in generated JS.
8. **`src/printer.ts`** — print the node back to canonical source
   (round-trip: `parse(print(ast))` must be stable).
9. **Tests** — see requirements below.
10. **`docs/SPEC.md`** — document the command (grammar, props, rendering,
    diagnostics) and add new codes to the diagnostic table.
11. **CHANGELOG** — one entry per change, under the next version.
12. **Version bump** — per the rules below; update `SPEC_VERSION` in
    `src/grammar.ts` when the spec version changes.

## Spec versioning rules

The spec version is `MAJOR.MINOR` (declared per-file with a
`// kelik: X.Y` header; a mismatch is warning `KL3016`). The compiler
package version is semver and moves with it.

- **Patch** (compiler `x.y.Z`): bug fixes that make the compiler match
  the existing spec. No grammar change, no new codes, output changes
  only where the old output was wrong.
- **Minor** (spec `X.(Y+1)`, compiler `x.(y+1).0`): backward-compatible
  additions — new commands, new optional props, new diagnostics for
  previously-unchecked mistakes, new plugin API surface. Existing valid
  programs keep compiling with identical output.
- **Major** (spec `(X+1).0`, compiler `(x+1).0.0`): anything that breaks
  existing programs or changes their output — removed/renamed commands
  or props, changed rendering, diagnostic codes repurposed, stricter
  checks that reject previously-valid pages.

Diagnostic codes are forever: never reuse or renumber a code, even a
retired one. Agents and docs key on them.

## Code style

- TypeScript, ESM, NodeNext: relative imports end in `.js`.
- `strict` mode; no `any` escapes in `src/` (tests may cast plugin
  fixtures).
- Phases never throw across their boundary: lexer, parser, semantic
  and `createRegistry` report `Diagnostic`s and keep going. `compile()`
  returns `output: null` on errors instead of raising.
- Determinism is a feature: no timestamps, randomness, or
  environment-dependent ordering in generated output. Same input →
  byte-identical output, always.
- Escape at the boundary: every user string reaching HTML passes
  `escapeHtml`/`escapeAttr`; every string reaching generated JS passes
  the JSON escaper. New code paths that emit user text need a test with
  `<script>` in the input.
- Comments explain *why* (contracts, trust boundaries, recovery
  choices), not what the next line does.
- Small, focused modules; the pipeline is
  Lexer → Parser → AST → Semantic → CodeGen and each phase depends
  only on earlier phases (plus `diagnostics.ts` / `plugins.ts`).

## Test requirements

Every change ships tests (`npm test`, Vitest, `tests/*.test.ts`):

- **Parser**: the command parses (AST shape + spans); malformed forms
  produce the right `KL2xxx` and recovery continues.
- **Semantic**: each rule fires its code; valid input produces no
  diagnostics.
- **Codegen, both targets**: output contains the expected markup/scene
  strings; the canvas mirror matches the drawn text; user text is
  escaped (`<script>` probe).
- **Determinism**: compiling twice yields identical bytes.
- **Weight**: new commands do not blow the budgets — check
  `tests/bench.test.ts` expectations and the baseline table in
  `docs/AGENT-LOOP.md`; update the table when numbers legitimately move.
- **Plugins**: registry validation, unknown-command (`KL3015`), and
  grammar-merge coverage live in `tests/plugins.test.ts` — extend it
  when the plugin contract changes.

Run before submitting:

```sh
npx tsc --noEmit
npm test
```

Both must be clean. If your change moves bench numbers, paste the
before/after `runBench` rows in the PR description.

## Review checklist

- [ ] Plugin prototype exists (or reason given why not)
- [ ] Grammar, AST, parser, semantic, both codegens, printer updated
- [ ] Diagnostics: codes allocated, documented in SPEC, fixes attached
      where mechanical
- [ ] Escaping covered by a `<script>`-probe test on both targets
- [ ] Determinism + bench numbers checked
- [ ] SPEC.md + CHANGELOG updated; version bumped per the rules
- [ ] `npx tsc --noEmit` and `npm test` clean
