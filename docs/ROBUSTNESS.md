# Kelik robustness audit

> **Historical snapshot.** This audit covers the **3.7.0**
> baseline (spec 3.7, audited while 3.8 was in flight). Verdicts,
> test counts and measured sizes below describe that moment —
> they are **not** current-state claims for the 3.20.x line.
> It is kept as the record of what was verified then and which
> gaps were named; several named gaps have since shipped.

Code-level audit of the documented feature set against the actual
compiler, renderer, data runtime and tests. This document records
what was verified, how, and what is weak. It is deliberately
unflattering where the evidence is weak: a feature is only called
ROBUST when it is implemented, covered by tests, **and** its
behaviour was reproduced by running the compiler during this audit.

## Scope and baseline

- **Audited release:** compiler 3.7.0 / spec 3.7 (`package.json`,
  `grammar.json`, README, `docs/SPEC.md`, `docs/ENGINE.md`,
  `SECURITY.md`, `CHANGELOG.md` 3.7.0 entry).
- **Baseline test state at milestone start (given):** 696 passed /
  1 failed (`tests/vscode-grammar.test.ts`, TextMate staleness) /
  1 skipped.
- **Tree state during the audit:** parallel workstreams were
  actively editing `src/` toward a 3.8 bump while this audit ran
  (`src/grammar.ts` already reports spec 3.8 / compiler 3.8.0;
  `package.json` still 3.7.0). Consequences, all observed live:
  - `npm run build` failed mid-audit with 7 TypeScript errors
    (`src/codegen/css.ts:456`, `src/expand.ts:120`,
    `src/parser.ts:617,1164`) and **passes again** at audit end.
    `tsc` emits JS despite type errors, so `dist/` briefly held a
    mix of 3.7 and 3.8 output.
  - Full suite at audit time: **704 passed / 17 failed / 1 skipped
    (722 total)** across 6 files (`codegen`, `edit-mode`, `layout`,
    `showcase`, `version`, `vscode-grammar`). 15 of the 17 are
    3.8-transition artefacts (version-consistency checks, golden
    hashes, CSS-string assertions, byte-budget ceilings) — not 3.7
    feature failures. Two are substantive and are treated as
    findings below: the TextMate staleness (now 2 failures, was 1)
    and the engine browser-QA tap-target regression (finding B3),
    which also fails when its test is run standalone.
  - `tests/vscode-grammar.test.ts` re-run at audit end: **2 failed
    / 3 passed** — the TextMate grammar now also lacks the new
    `FUNCTION` command and `HEIGHTSMALL` property. Another
    workstream regenerates the grammar; this audit did not fix it.
- Verdicts below judge the **3.7 documented claims**. Where the
  in-flight 3.8 changes alter the picture, the matrix says so
  explicitly ("at audit time").

## Methodology

1. **Inventory.** Feature claims were taken from `README.md`
   (engine loop, two targets, layout, Click-to-Edit, EXPLAIN,
   voice, SEO, measured sizes, interactions/a11y/assets, budgets/
   proof, CLI reference, Kelik Data GitHub + Supabase, agent API,
   security model), `docs/SPEC.md` (§§6–8, 10, 13.1–13.7),
   `docs/ENGINE.md`, `SECURITY.md`, the `CHANGELOG.md` 3.7.0 entry,
   and `grammar.json` (56 commands, 73 error codes at 3.7).
2. **Mapping.** Each claim was mapped to its implementing
   module(s) under `src/` and its test file(s) under `tests/`
   (34 test files, ~12,000 lines at audit start).
3. **Active verification** (not just reading):
   - `npm run build`; full `vitest run`; targeted re-runs
     (`tests/vscode-grammar.test.ts`, data/supabase suites,
     `tests/engine.test.ts` browser-QA test standalone).
   - CLI compiles of every `examples/*.kelik` (html + canvas),
     `examples/restaurant/restaurant.kelik`, `examples/multi-page`
     (`kelik build`), and the full engine loop on
     `examples/engine-demo/brief.json`
     (`brief validate → generate → repair → qa → deploy --dry-run`,
     plus `kelik tools` diffed against `docs/engine-tools.json`).
   - Determinism: compile twice + `diff` (html plain page, canvas
     layout page); `generateSite` twice via API and CLI + `diff -r`;
     Supabase migration generated twice + `diff`.
   - Proof: `kelik verify` on every compiled output above; a
     one-byte tamper (`Hello`→`Hallo`) to confirm failure.
   - Machine fixes: compiled a page with KL3024 + KL3003 + KL3014,
     applied each `fix.edits` via the public `applyEdits`, and
     recompiled to a clean page with output.
   - Click-to-Edit: `applySpanEdit` round-trips including quotes,
     backslashes, embedded newlines, sequential edits with
     `shiftSpansAfterEdit`, and empty-text edits.
   - Voice: `kelik voice` on `examples/voice-demo.txt` diffed
     against the committed `examples/voice-demo.kelik` (identical);
     partial-success behaviour via `voiceToKelik` on a transcript
     with an ununderstood line.
   - Budget: canvas compile of `examples/budget.kelik` (must fail
     KL3022), html compile + verify, malformed budget KL3021.
   - Security guards: `javascript:` URL, `</script>` injection in
     text, GitHub-token-shaped strings, `TOKEN` prop, Supabase
     service-role JWT shapes, http form endpoint.
   - Assets: generated a real 1600×900 PNG, ran `kelik assets`,
     compiled with the manifest, checked `srcset`/`width`/`height`
     and the `assets` proof claim.
   - Supabase: `kelik db create --backend supabase` on the
     restaurant example; read the generated SQL end to end.
   - Engine QA in browser mode (headless Chromium is present in
     this environment, so browser checks really ran).
4. **Verdicts.** ROBUST = implemented + tested + behaviour
   reproduced in step 3. PARTIAL = implemented but thin tests,
   mock-only verification, warning-only enforcement, or known
   limits. BROKEN = documented but missing/failing, with a
   reproduction. UNTESTED = implemented, no meaningful test or
   live verification path in the repo.

## Feature matrix

| Feature | Docs claim | Module | Tests | Verdict | Evidence / gaps |
| --- | --- | --- | --- | --- | --- |
| Lexer → parser → AST → printer round-trip | Structured phases, best-effort AST, `print()` round-trips (SPEC §§3–5, AGENTS "AST manipulation") | `src/lexer.ts`, `src/parser.ts`, `src/ast.ts`, `src/printer.ts` | `lexer`, `parser`, `agent` (round-trips on all examples), `supabase` (demo canonical-equal) | ROBUST | Printer round-trip on `zee-developers.kelik` reproduced byte-identical output; `compile()` on 5 garbage inputs returned diagnostics, never threw. |
| Safe by construction (closed vocabulary, escaping, URL allowlist) | Agent "cannot emit broken markup… or script injection" (README §1, SPEC §11, SECURITY model) | `src/semantic.ts`, `src/grammar.ts`, `src/codegen/html.ts`, `src/codegen/canvas.ts` | `semantic`, `codegen`, `canvas`, `agent`, `data-security` | ROBUST | Reproduced: `javascript:` URL → KL3003 error with fix; `</script><script>alert(1)</script>` as H1 text emitted escaped (`&lt;`), no raw breakout; unknown ACTION/TYPE are errors. Caveat: plugin `renderHtml` output is inserted as-is (documented trust model) — the guarantee holds for core Kelik, not plugin code. |
| Deterministic output | "Same source + same options → byte-identical file, proof included" (README §2) | `src/compiler.ts`, `src/proof.ts`, `src/engine/generate.ts`, `src/data/supabase/sql.ts` | `budget-proof`, `layout`, `engine`, `supabase` | ROBUST | Compile-twice diffs identical (html plain, canvas layout); `generateSite` twice identical via API and CLI (`diff -r` clean); Supabase SQL content identical across runs (migration *filename* carries a timestamp, content does not). |
| Diagnostics with stable codes + machine fixes | Every problem has a stable `KL####` code, span, and often a `fix` (README §3) | `src/diagnostics.ts`, `src/fixes.ts`, `src/semantic.ts` | `agent` (fix application per code), `a11y`, `budget-proof` | PARTIAL | Fix loop reproduced end to end (KL3024/KL3003/KL3014 applied → clean recompile). Two gaps: the documented `applyFix` API export is missing (BROKEN B1); the KL3014 fix inserts `ALT ""`, i.e. it silences the error by declaring the image decorative — the fix description says so, but an agent applying fixes blindly will mark real images decorative. SPEC §8 was missing KL3038–KL3046 rows (fixed in this audit, see Doc corrections). |
| Public programmatic API | `compile`, `explain`, `voiceToKelik`, `verifyDocument`, `print`, `applyFix`/`applyEdits`, engine functions… (README "For AI agents", AGENTS, AGENT-LOOP, `llms.txt`) | `src/index.ts` | `agent`, `cli`, `engine` (all import from `../src/*.js` directly) | BROKEN | `applyFix` is documented in four places as importable from `"kelik"` but `src/index.ts` re-exports only `applyEdits`. Tests import `applyFix` from `../src/fixes.js`, which masks the gap. See B1. All other spot-checked exports (`compile`, `explain`, `voiceToKelik`, `verifyDocument`, `print`, `applySpanEdit`, `generateSite`, `repairProject`, `qaProject`, `validateBrief`, `buildToolManifest`) exist and work. |
| HTML target (default) | Semantic HTML + inline CSS, zero JS without actions, smallest bytes (README, SPEC §7.2) | `src/codegen/html.ts`, `src/codegen/css.ts` | `codegen`, `target-a11y`, `layout`, `showcase` | ROBUST | Plain page: 0 `<script>` tags; contact page: exactly the form runtime. All example compiles verify. Note: output grew past the 5,100-byte test ceiling for `zee-developers.kelik` (5,155 B at audit time) — a 3.8-transition failure of `tests/codegen.test.ts`, and the README size table no longer matches the current `dist/` (see Lightweight sizes). |
| Canvas target: mirror, Reader view, keyboard | Visually-hidden identical mirror (clip technique, never `display:none`), Reader view, full keyboard support, `<noscript>` fallback (README, SPEC §7.1) | `src/codegen/canvas.ts` (4,044 lines) | `canvas` (38 tests, vm runtime harness), `target-a11y`, `scroll32`, `mobile` | ROBUST (implementation) / PARTIAL (browser evidence) | Emitted CSS uses `clip:rect(0 0 0 0)` + `clip-path:inset(50%)`; Reader toggle and `<noscript>` present; mirror-equivalence is proof-checked on every compile. Behavioural evidence in-repo is a Node vm harness, not a real browser: the cross-browser suite (`tests/browsers/run.mjs`) drives two sites whose `dist/` folders live **outside** this repo (`../wh-driving-kelik`, `../zarvik/site-v2`) and skips silently when absent — in a fresh clone it verifies nothing (UNTESTED row below). |
| Layout 3.0 (bands, COLUMNS, CAROUSEL, sticky, heroes, instance props) | Full-bleed bands, 480–1600px column, 2–4 columns, carousel with auto-advance, KL3025–3027 (README, SPEC §7) | `src/codegen/css.ts`, `src/codegen/canvas.ts`, `src/semantic.ts` | `layout` (26), `tutorial-layout` (20), `showcase` | ROBUST at 3.7; PARTIAL at audit time | `examples/layout.kelik` compiles and verifies on both targets. At audit time 6 `layout` tests fail on CSS-string assertions (`@media(max-width:760px)` vs expected `759px`, dropped `!important`) — behaviour appears equivalent, tests are brittle; the parallel 3.8 workstream owns the fix. The example itself ships KL3051 contrast warnings (1.68:1 pill link) — see Accessibility. |
| Mobile parity + native scroll (3.1/3.2) | Hamburger nav, CALLBAR, DPR cap, touch direction lock (CHANGELOG, SPEC §13.4) | `src/codegen/canvas.ts`, `src/codegen/css.ts` | `mobile` (16), `scroll32` (8) | PARTIAL | Tests pass and exercise the runtime in a harness, but there is no real-device or real-browser evidence in the repo suite (see browser-suite row). Canvas limits (no mobile virtual keyboard, no text selection outside Reader) are documented honestly. |
| Click-to-Edit (2.1) | Span-exact literal replacement; saved source always recompiles; verify passes unedited (README, SPEC §7.1.9) | `src/edit.ts`, `src/codegen/canvas.ts` | `edit-mode` (27: spans, round-trips, goldens) | ROBUST | Reproduced via API: edits containing quotes/backslashes/newlines, sequential edits with span shifting, and empty edits all recompile clean. `--edit` compile of `edit-demo.kelik` (69,786 B) verifies. The browser runtime shares the tested helpers (`EDIT_JS_HELPERS` twins in `src/edit.ts`). One `edit-mode` golden test fails at audit time (3.8 output drift), not a round-trip failure. |
| EXPLAIN mode (2.2) | Measured walkthrough, JSON schema, works on broken files (README, SPEC §13.2) | `src/explain.ts` | `explain` (22) | ROBUST | Text and `--json` output reproduced; sizes in the report match real compiles; suggestions only from failed checks. The README's excerpted sample output is stale (sizes 4,944/45,095 vs current 5,155/45,146). |
| i18n mechanism (2.2) | `--lang en\|ur`; Urdu is a stub, untranslated messages fall back and are marked (README, SPEC §13.1) | `src/i18n/` | `i18n` (17) | PARTIAL (by design) | Mechanism verified: `--lang ur --json` marks `fallback: true`, codes/spans/fixes unchanged; `--lang xx` is a usage error (exit 2). Urdu coverage is headings + common diagnostics only (`src/i18n/ur.ts`, 41 lines) — correctly labelled a stub, but no user should expect Urdu diagnostics today. |
| Voice authoring (2.3) | Deterministic transcript parser, partial success, Zarvik aliases (README, SPEC §13.3, VOICE.md) | `src/voice.ts` | `voice` (37) | ROBUST | `kelik voice` on the committed transcript reproduces `examples/voice-demo.kelik` byte-for-byte, exit 0. Ununderstood line → `partial: true`, skipped line reported with a suggestion, page still generated. Minor wording gap: the CLI prints "generated source checks clean" while the generated source carries warnings (KL3041/KL3051/KL3053) — "clean" means no errors, which the output does not say. |
| Budget contract (1.2) | `BUDGET` fails the build over limit (KL3022, contributors named), warns within 10% (KL3023), malformed = KL3021 (README, SPEC §6.7) | `src/proof.ts`, `src/compiler.ts`, `src/semantic.ts` | `budget-proof` (40), `showcase` | ROBUST | Reproduced exactly as documented: canvas `budget.kelik` fails KL3022 (38,950 B vs 26,000 B, runtime 30,342 B named); html passes at 3,075 B; `BUDGET "20XB"` → KL3021. `kelik check` measures the resolved target. |
| Proof record + `kelik verify` + BADGE | Every claim recomputed from the file; flipping any byte fails (README §4, SPEC §§7.5–7.6) | `src/proof.ts`, `src/verify.ts` | `budget-proof`, `agent`, `supabase`, `interactions`, `assets` | ROBUST | Verify passes on every compiled example, multi-page output, restaurant page (incl. `data-schema`, `data-encryption`, `data-payments` claims) and edit-mode page. One-byte tamper fails build-hash/visible-hash/mirror-hash with exit 1. Verify re-derives interactions, assets, forms, integrations and data claims, not just sizes. Honest limit (documented in `src/verify.ts`): verify proves the record is truthful; a page with a 1.68:1 contrast pair still verifies, because the failing pair is reported accurately. |
| Grammar as single source of truth + VS Code extension | `grammar.json` generated from `src/grammar.ts`, "cannot drift"; TextMate highlighting generated from `grammar.json` (README, AGENTS) | `src/grammar.ts`, `scripts/gen-textmate.mjs`, `editors/vscode/` | `agent` (grammar/analyzer consistency), `vscode-grammar` (5), `version` (7) | BROKEN | The analyzer↔grammar link holds, but the generated artefacts drift in practice: TextMate grammar failed 1 test at baseline and 2 at audit time (`FUNCTION`, `HEIGHTSMALL` missing); committed `grammar.json` currently differs from live `kelik grammar` output by 244 diff lines (3.8 bump not yet regenerated/committed). "Cannot drift" is true only when someone runs `npm run gen-grammar` — nothing in the default test gate forces it except the failing test itself. See B2. |
| Plugins + bench + migrate | `plugin:NAME` commands via documented API; `kelik bench`; `kelik migrate` reports (README, SPEC §13) | `src/plugins.ts`, `src/bench.ts`, `src/cli.ts` | `plugins` (17), `bench` (5), `cli` | PARTIAL | Bench and migrate reproduced (`migrate` correctly reports 3.7 file under a 3.8 compiler as compatible). Plugins are tested at API level; the worked example (`examples/plugins/testimonial.js`) is exercised by tests, not by a CLI end-to-end in this audit. Plugin HTML is trusted code (documented). Minor: `stats.requests` counts "1 document + images" while the proof's `requests` counts external requests only — same word, two definitions (both documented in code, neither in README). |
| STYLES/CLASS cascade (3.4) | Classes with EXTENDS, variants, precise controls; KL3043–3046 (CHANGELOG, SPEC §6.4) | `src/codegen/css.ts`, `src/semantic.ts`, `src/expand.ts` | `layout`, `multipage`, `engine` (generated `styles.kelik`) | ROBUST | Reproduced: `big-card EXTENDS card` inherits background/colour and overrides padding (20px wins in cascade order); unused class warns KL3046; unknown class KL3043 with did-you-mean fix (also exercised by engine repair). SPEC §8 lacked the KL3043–3046 rows — fixed in this audit. |
| Multi-page projects (3.5) | INCLUDE nesting + cycle detection, LAYOUT/SLOT merge, PAGES nav with active state, design tokens (SPEC §10.3) | `src/expand.ts`, `src/project.ts` | `multipage` (20), `tutorial-layout` | ROBUST | `kelik build examples/multi-page` builds 4 pages, all verify; `aria-current="page"` present; `nav: false` page built but absent from nav; token colour `#0b6e4f` resolved into output. Placeholder Web3Forms key correctly warns KL3041 instead of pretending to deliver. |
| Working forms (3.5) | Web3Forms/https delivery, honeypot, success only on confirmed 2xx, honest "not connected" state (SPEC §10.4) | `src/forms.ts`, `src/codegen/html.ts`, `src/codegen/canvas.ts` | `forms` (16) | ROBUST (logic) / PARTIAL (live delivery) | Reproduced all states: no ACTION → KL3041 warning + not-connected message; placeholder key → warning; real-shaped key → clean; `http://` endpoint → KL3041 **error**, no output. Honeypot (`botcheck`) present in output. No test in the repo delivers to a real Web3Forms/https endpoint — delivery is verified against the runtime's fetch logic and mocks, not a live inbox. |
| Integrations (3.5) | GA4 `ANALYTICS` (KL3042), `BUSINESS` → LocalBusiness JSON-LD, never invent facts (SPEC §10.5) | `src/integrations.ts`, `src/semantic.ts` | `integrations` (10) | ROBUST | Reproduced: valid GA4 id emits gtag, malformed id → KL3042; BUSINESS emits JSON-LD; verify re-checks both claims. Engine-generated sites carry the schema and pass the QA schema check. |
| Safe interactions (3.7) | TABS/ACCORDION/MODAL/COUNTDOWN/OPENHOURS/REVEAL/SHOWIF + ONCLICK verbs; real ARIA in HTML, focusable hit regions + modal trap on canvas; KL3047–3049 (SPEC §7.7) | `src/interactions/model.ts`, `src/interactions/runtime.ts`, `src/codegen/canvas.ts` | `interactions` (38) | ROBUST | Reproduced: unknown TOGGLE target → KL3047 error; valid page emits `role="tab"`/`aria-expanded`; canvas mirror carries all widget content; canvas modal filters hit list to modal-only while open (focus trap) and closes on Escape/backdrop; HTML modal uses native `<dialog>`/`showModal` with focus restore. Proof `interactions` claim is re-derived by verify. Runtime behaviour beyond compile-time emission is covered by harness tests, not a real-browser run in `npm test`. |
| Accessibility checks (3.7) | Missing ALT is an error (KL3014); heading order, contrast with ratios + suggested colours, 44px targets, landmarks, names; skip link + `:focus-visible`; `kelik a11y` (SPEC §7.8) | `src/a11y.ts`, `src/semantic.ts` | `a11y` (39), `target-a11y` (19) | PARTIAL | Checks all fire as documented (KL3051 reproduced with ratio 4.10:1 and a passing-colour fix; `kelik a11y --strict` exits 1 on warnings). But KL3050–KL3054 are **warnings**: builds succeed and ship failing pages — the bundled `layout.kelik` example itself compiles with a 1.68:1 link. Enforcement exists only if the author runs `kelik a11y --strict` or engine QA. README's phrasing ("Accessibility is compile-time") is true; it is not compile-*blocking* except for ALT. |
| Asset pipeline + FONT (3.7) | `kelik assets` webp+jpg variants 480/960/1440, manifest auto-load, srcset/canvas picking, budget + proof integration; self-hosted or Google fonts, KL3055/KL3062 (SPEC §7.9) | `src/assets/`, `src/codegen/html.ts`, `src/codegen/canvas.ts` | `assets` (22) | ROBUST (assets) / PARTIAL (fonts) | Assets reproduced live: 1600×900 PNG → 6 variants, manifest written, compile emits webp `srcset` + `width`/`height`, verify passes the `assets` claim (3,328 typical bytes). Gaps: (1) generated `.jpg` variants are never referenced — HTML `srcset` lists webp only, so the jpg set is dead weight unless canvas picks it; (2) `kelik assets <dir>` on a folder with no Kelik project fails with "cannot read main.kelik" — the `[dir\|files...]` help text overpromises (it scans `.kelik` files, not image files); (3) a remote `https://…/font.woff2` FONT source is accepted and preloaded with no warning, while SPEC §7.9 describes local files or the explicit `google:` opt-in — arbitrary third-party font hosts get visitor IPs without the documented opt-in framing. KL3055 correctly rejects bad extensions and malformed `google:` sources. |
| Kelik Data — GitHub backend (3.3) | AES-GCM v2 (PBKDF2 600k, HKDF, AAD binding, padding), X25519 sealing for PR submissions, KL3030/KL3033 guards, conflict/offline handling, `kelik db` CLI (SPEC §13.5, SECURITY.md) | `src/data/crypto.ts`, `src/data/runtime.ts`, `src/data/github.ts`, `src/data/schema.ts`, `src/data/secrets.ts` | `data` (26), `data-seal` (22), `data-security` (26), `data-cli` (7) | PARTIAL | All 101 data/supabase tests pass, including mock-GitHub runtime end-to-end, seal/unseal round-trips, and secret-shape guards (reproduced: `TOKEN` prop and token-shaped strings → KL3030). Limits: the real GitHub Contents API is never exercised in the suite (mock server only); crypto correctness rests on WebCrypto primitives + format tests, with no independent review in-repo beyond `docs/SECURITY-AUDIT-3.3.md` (self-audit). SECURITY.md's threat model is unusually honest (shared-key model, git-history permanence, verifier-as-oracle) and matches the implementation's stated parameters. |
| Kelik Data — Supabase SQL + RLS (3.7) | Deterministic migration: typed tables, RLS owner/staff/kitchen, realtime, atomic ACTION RPCs; service-role keys hard errors (SPEC §13.7) | `src/data/supabase/sql.ts`, `src/semantic.ts` | `supabase` (27) | PARTIAL | Migration generated and read end to end: profiles + `kelik_role()`, per-table policies, queue public-submit policy (`status='pending'`), realtime publication guard, `sell-item` RPC with `stock >= p_qty` guard + `revoke/grant`. Deterministic content. **Not verified against real Postgres.** One concrete risk: the `kelik profiles owner manage` policy runs `exists (select 1 from public.profiles …)` *on the profiles table itself* — the classic Supabase RLS self-reference pattern that can raise infinite-recursion errors at runtime; the `security definer` helper `kelik_role()` exists but this policy does not use it. Mock-PostgREST tests cannot catch this. Also the RPC inserts the sold item's name as the order's customer `name` (`select s."name", '', s."name", …`) — semantically odd for staff sales, undocumented. |
| Kelik Data — Supabase runtime + Stripe payments (3.7) | Queue moderation, LIVE tables (websocket + polling fallback), PAYMENT/PAYBUTTON with `client_reference_id` binding, ENCRYPTED + SEALKEY (KL3057–3061) | `src/data/supabase/runtime.ts`, `src/data/crypto.ts` | `supabase` (mock-PostgREST E2E: order → approve → kitchen → sell → oversell refused → pay) | PARTIAL | Restaurant example compiles clean on both targets and verifies (incl. `data-payments` claim, 3 Stripe links). Mock E2E passes. No real Supabase project or Stripe checkout is exercised anywhere in the repo — realtime websocket behaviour, RLS enforcement and webhook verification are mock-verified only. Compiler guards reproduced (KL3057 config, KL3030 secret shapes with realistic JWTs; note a short-signature fake JWT falls through to KL3057 — acceptable, real service keys match the shape). |
| Engine: brief validation + generation (3.6) | KB diagnostics by JSON path; 5 industry packs; honesty rule (no invented prices/facts); byte-identical regeneration (ENGINE.md) | `src/engine/brief.ts`, `src/engine/packs.ts`, `src/engine/generate.ts` | `engine` (17) | ROBUST | Full CLI loop reproduced: brief validates, 5-page site generated (15 files), TODOs flag placeholder photos + missing GA4 instead of inventing facts. Fresh generation differs from committed `examples/engine-demo/site` only by the 5 repair-applied colour fixes — the committed site is the post-repair state, as documented. |
| Engine: repair loop | Applies machine fixes grouped by file, bounded rounds, full log; unfixable diagnostics reported, never guessed (ENGINE.md) | `src/engine/repair.ts`, `src/fixes.ts` | `engine` | ROBUST (behaviour) / PARTIAL (committed artefact) | Reproduced: 5 KL3051 fixes applied across 4 files, project compiles clean, exit 0. But the committed `examples/engine-demo/repair-log.json` says `ok: false` with 10 errors remaining after 2 iterations, while the demo README claims "3 fixes applied (KL3024, KL3043, KL3008)" — the committed log matches neither the README nor a fresh run. The artefact is stale/inconsistent and should be regenerated. |
| Engine: QA (static + browser) | Deterministic thresholds; browser screenshots at 1300/390, overflow ≤1px, tap targets ≥44px; "generated sites pass the QA thresholds" (ENGINE.md, CHANGELOG 3.7) | `src/engine/qa.ts` | `engine` (static + browser tests) | BROKEN at audit time | Static QA reproduced: 48 passed / 0 failed (`--no-browser`). Browser QA on the engine's own generated demo site: **91 passed / 7 failed, exit 1** — every failure is tap-target height (27px) on block CTA links ("Send an enquiry", "See all lessons", mailto link). Root cause: `a.k-link{display:block}` in `src/codegen/css.ts` carries no `min-height`/padding, and the QA probe treats non-inline links as pill/block targets. The existing test "browser QA passes the demo site with screenshots" fails standalone at audit time. At the 3.7 baseline this passed (696/1), so this is a regression from the in-flight 3.8 CSS changes — but as the tree stands, the engine loop does not reach QA PASS on its own demo brief, contradicting the CHANGELOG claim. See B3. |
| Engine: deploy + tool manifest | Vercel CLI or GitHub Pages workflow; tokens never handled; `kelik tools` MCP-style manifest (ENGINE.md) | `src/engine/deploy.ts`, `src/engine/manifest.ts` | `engine` (deploy plans) | PARTIAL | Dry-runs reproduced for both targets (correct steps, nothing written, no token material in plans — test asserts no `VERCEL_TOKEN=` leakage). No real deploy is exercised in the repo. `kelik tools` output differs from committed `docs/engine-tools.json` only by version string (3.8.0 vs 3.7.0, in-flight bump). |
| CLI surface, exit codes, JSON modes | Exit 0/1/2 contract; `--json` everywhere agents need it; `check` codegens for real budget measurement (README CLI reference) | `src/cli.ts` (3,384 lines) | `cli` (28), `data-cli` (7) | ROBUST | Reproduced: missing file → 1, unknown command/flag/language → 2, compile errors → 1, warnings-only → 0, QA fail → 1, voice partial → 1. README's CLI reference omitted the entire engine + `db sealkey/unseal/compact/rotate-password` surface — fixed in this audit. |
| SEO / mirror claim | Canvas mirror makes pages indexable; ranking equivalence explicitly **not** claimed; measurement protocol shipped (README SEO section, SPEC §7.1.3) | `src/codegen/canvas.ts`, `src/proof.ts`, `examples/seo-test/` | `canvas`, `budget-proof` (mirror equivalence) | PARTIAL | The docs are honest and the equivalence half is machine-verified (visible/mirror hashes equal; verify recomputes). The empirical half — whether search engines extract mirror content as completely as HTML — has a protocol (`examples/seo-test/`) but no results recorded in the repo. "Indexable" is proven; anything beyond that is UNTESTED, exactly as the docs say. |
| Lightweight output / measured sizes | Plain page 1,967 B; per-example size table; test-enforced ceilings (README "Measured output sizes") | `src/compiler.ts` (`stats`), `src/bench.ts` | `codegen` (byte ceilings), `bench`, `showcase` | PARTIAL | Current `dist/` measures plain 1,989 B html / 31,143 B canvas, zee-developers 5,155 B, layout-html 13,731 B — the README table (1,967 / 4,944 / 13,059) describes 3.7.0 and cannot be re-verified after the in-flight rebuild; `docs/SHOWCASE.md` numbers are explicitly Kelik 2.0.0 measurements and its "Kelik 2.0 has no includes" limitation text is obsolete. The HTML target is still genuinely small and feature-gated (verified: no JS on a plain page), but every published number needs regeneration at the 3.8 cut. Canvas plain-page cost (~31 KB, ~11 KB gzip) matches the table. |
| Cross-browser smoke suite | Chromium/Firefox/WebKit × desktop/mobile on two built sites (docs/BROWSER-TESTS.md) | `tests/browsers/run.mjs` | — (not in `npm test`) | UNTESTED (in-repo) | The suite drives `../wh-driving-kelik/dist` and `../zarvik/site-v2/dist` — outside this repo — and "skips never fail the run". `tests/browsers/last-run.json` shows a passing run on the maintainer's machine (2026-12-10), but a fresh clone cannot reproduce it. Canvas rendering in real Firefox/WebKit therefore has no in-repo evidence. |
| `SCRIPT` reserved block | Stored in AST, never executed/emitted (SPEC §6.6) | `src/parser.ts`, `src/grammar.ts` | `parser` | ROBUST | Behaves exactly as specified (a documented no-op). Listed for completeness: anyone expecting author scripting will find none, by design. |

**Counts (36 rows):** ROBUST 17 · PARTIAL 15 · BROKEN 3
(public API `applyFix`, grammar/TextMate drift, engine browser QA
at audit time) · UNTESTED 1 (cross-browser suite). Several PARTIAL
rows split by sub-feature as noted in their cells.

## Broken items — reproductions

### B1. `applyFix` is documented as public API but not exported

README ("For AI agents"), `docs/AGENTS.md` (two code samples),
`docs/AGENT-LOOP.md` and `llms.txt` all instruct agents to
`import { applyFix } from "kelik"`. `src/index.ts` re-exports only
`applyEdits` from `src/fixes.ts`; `applyFix` exists in
`src/fixes.ts:88` but is not re-exported.

```sh
$ node -e "import('/home/hatch/workspace/kelik/dist/index.js').then(m=>console.log('applyFix' in m, 'applyEdits' in m))"
false true

$ node /tmp/kelik-audit/fix-test.mjs   # import { compile, applyFix } from '.../dist/index.js'
SyntaxError: The requested module '.../dist/index.js' does not provide an export named 'applyFix'
```

Impact: an agent following the documented repair loop crashes on
import. Tests mask it by importing `../src/fixes.js` directly.
Fix: add `applyFix` to the `src/index.ts` re-export (one line);
add a test that imports the public surface from `src/index.ts`.

### B2. Generated grammar artefacts drift (TextMate + `grammar.json`)

Baseline: 1 failing test. At audit time: 2 failing tests, and the
committed `grammar.json` is 244 diff lines behind live output.

```sh
$ npx vitest run tests/vscode-grammar.test.ts
FAIL covers every grammar.json command name
  AssertionError: TextMate grammar should highlight FUNCTION
FAIL covers every head/style property name, including TARGET
  AssertionError: TextMate grammar should highlight HEIGHTSMALL
Tests  2 failed | 3 passed (5)

$ node dist/cli.js grammar | diff grammar.json - | wc -l
244
```

Impact: VS Code highlighting silently misses new commands/props;
agents reading committed `grammar.json` get a stale language
definition. The README claim that `grammar.json` "cannot drift"
holds only when `npm run gen-grammar` is run. Fix: regenerate
(another workstream owns this); consider failing CI on
`git diff grammar.json` after regeneration.

### B3. Engine-generated site fails its own browser QA (tap targets)

At the 3.7 baseline this passed; in the current tree it does not.
Reproduction:

```sh
$ node dist/cli.js generate --brief examples/engine-demo/brief.json --out /tmp/site
$ node dist/cli.js repair /tmp/site        # 5 fixes, compiles clean
$ node dist/cli.js qa /tmp/site            # browser checks on
FAIL Tap targets ≥ 44px (index.html · desktop-1300): "Ask about manual lessons" 301×27, …, "Send an enquiry" 351×27
FAIL Tap targets ≥ 44px (contact.html · mobile-390): "hello@passfirst.example" 350×27
QA FAIL: 91 passed, 7 failed, 0 warnings, 0 skipped.   (exit 1)

$ npx vitest run tests/engine.test.ts -t "browser QA passes"
FAIL browser QA passes the demo site with screenshots
```

Root cause: `src/codegen/css.ts` emits `a.k-link{display:block}`
with no `min-height` or vertical padding, so block CTA links
render 27px tall; `src/engine/qa.ts` correctly flags non-inline
links under 44px. This contradicts the CHANGELOG 3.7 claim that
renderer tap-target work means "generated sites pass the QA
thresholds". Fix options: give `a.k-link` a 44px `min-height`
(with flex centring) in the HTML CSS, or have the packs emit pill
links for CTAs. Do not weaken the QA threshold.

## Top risks, ranked

1. **Supabase RLS never run against real Postgres.** The generated
   migration is the security boundary for every Supabase-backed
   site, yet it is verified only against a mock PostgREST. The
   self-referencing `profiles` owner-manage policy is a known
   recursion hazard. One real `supabase db push` + role-matrix
   test would retire most of this risk.
2. **Agent-facing API break (`applyFix`).** Kelik's core pitch is
   the agent repair loop; the documented entry point for it does
   not import. Cheap to fix, embarrassing to ship.
3. **Engine loop currently cannot reach QA PASS.** The flagship
   demo brief fails browser QA on tap targets (B3). Until fixed,
   "brief → verified website" ends at a red QA report for the
   exact site shape the packs generate.
4. **Warning-only accessibility enforcement.** Contrast/heading/
   landmark failures ship by default; even the bundled layout
   example carries a 1.68:1 link. Sites generated for clients
   will accumulate a11y debt unless `--strict`/QA is wired into
   every build. Consider making KL3051 an error for
   engine-generated projects, or failing `kelik build` on a11y
   errors+contrast by default.
5. **Artefact drift discipline.** `grammar.json`, TextMate
   grammar, `docs/engine-tools.json`, README size table,
   `docs/SHOWCASE.md` (2.0.0 numbers), engine-demo `repair-log.json`
   — six published artefacts are stale in different ways. Each is
   individually minor; together they undermine the "verifiable"
   positioning. A release checklist step ("regenerate + diff all
   checked-in generated files") would prevent recurrence.
6. **Live-service verification gaps.** Real GitHub API, real
   Supabase, real Stripe, real Web3Forms, real Vercel/GitHub
   Pages deploys, and real Firefox/WebKit rendering are all
   mock- or skip-verified. The mocks are good (101 data tests,
   full mock E2E flows), but first contact with each real service
   is still ahead of the project.
7. **Remote FONT sources bypass the documented privacy opt-in.**
   Any `https://` font URL is preloaded without the warning
   framing applied to Google Fonts. Either restrict FONT sources
   to local paths + `google:` (as SPEC §7.9 describes) or document
   remote hosts as an explicit opt-in with the same IP-visibility
   note.

## Recommended fixes

In priority order:

1. Export `applyFix` from `src/index.ts`; add a public-surface
   smoke test importing from `src/index.ts` (B1).
2. Give block links a ≥44px target in HTML CSS (`a.k-link`
   `min-height:44px` + flex alignment) and re-run
   `tests/engine.test.ts` browser QA + `kelik qa` on the demo
   brief to green (B3).
3. Run the generated Supabase migration against a real Postgres
   (local Supabase or plain PG with auth stubs); fix the
   `profiles` owner-manage policy to use `kelik_role()` if
   recursion reproduces; add the role-matrix result to
   `tests/supabase.test.ts` as a recorded fixture or a
   docker-gated test.
4. Regenerate all checked-in generated artefacts at the 3.8 cut:
   `grammar.json`, TextMate grammar, `docs/engine-tools.json`,
   README size table + EXPLAIN sample, engine-demo
   `repair-log.json` + QA report; refresh or retire
   `docs/SHOWCASE.md` numbers (B2, risk 5).
5. Decide the FONT remote-URL policy (restrict or document) and
   align SPEC §7.9, `src/grammar.ts` FONT description (which also
   cites a non-existent "SPEC §16" — should be §7.9), and the
   semantic check.
6. Either emit jpg variants in HTML `srcset` (e.g. `<picture>`
   with webp source + jpg fallback) or stop generating them;
   fix `kelik assets` help/error path for directories without a
   Kelik project.
7. Make the KL3014 fix insert a TODO-style placeholder that keeps
   the build failing until a human/agent writes real alt text —
   or keep `ALT ""` but rename the fix description so blind
   fix-application is visibly a semantic decision.
8. Wire `kelik a11y --strict` (or equivalent) into `kelik build`
   for engine-generated projects so generated sites cannot ship
   contrast failures silently.
9. Make the cross-browser suite self-contained (build its fixture
   sites from `examples/` inside the repo) or drop the
   cross-browser claim from docs until it is.
10. Reword the voice CLI success line to "generated source has no
    errors (N warnings)" when warnings exist.

## Doc corrections made during this audit

Minimal, doc-only; no `src/` or `tests/` edits:

- `docs/SPEC.md` §8: added the nine missing error-code rows
  KL3038–KL3046 (INCLUDE/LAYOUT/token/form/integration/class
  codes existed in `grammar.json` and the analyzer but not in the
  spec table; the table jumped KL3037 → KL3056 → KL3047).
- `README.md` CLI reference: added the missing commands
  (`build --target/--out`, `db create --backend supabase`,
  `db sealkey/unseal/compact/rotate-password`,
  `brief validate`, `generate`, `repair`, `qa`, `deploy`,
  `tools`) so the reference matches `kelik --help`.
- `README.md` testing line: replaced the stale "(387 tests)" with
  a pointer to this audit's baseline.
- `README.md` milestone table: corrected the duplicated row
  number (Release 26 → 29) and replaced "Full suite passing"
  with the audited 3.7.0 baseline (696 passed / 1 failed /
  1 skipped).

Not corrected here (needs code or the 3.8 workstream): the
`applyFix` export (B1, code), grammar/TextMate regeneration (B2,
generated artefacts), README size table and version strings
(3.8 cut), `src/grammar.ts` "SPEC §16" citation (code comment
inside a generated description), engine-demo `repair-log.json`
(regenerate by re-running the loop).

## What was not verified

- Real GitHub, Supabase, Stripe, Web3Forms, Vercel and GitHub
  Pages services (all mock/dry-run verified only).
- Real-browser canvas rendering in Firefox/WebKit, real mobile
  devices, screen-reader behaviour of the mirror/Reader view.
- Search-engine treatment of the canvas mirror (protocol exists;
  no measurements in-repo).
- Performance under load (`kelik bench` measures compile time and
  output size only; no runtime performance testing of generated
  pages beyond QA thresholds).
- The in-flight 3.8 features visible in the tree during the audit
  (`FUNCTION`, `SCHEDULE`, `ON`, `API` commands in live grammar
  output) — out of scope for a 3.7 audit; several 3.8-transition
  test failures were observed and are noted where they affect 3.7
  claims.
