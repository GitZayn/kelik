# Kelik Guarantees (introduced v3.10, Track A; current spec 3.20)

This document states precisely what Kelik checks (the guarantee
set landed in 3.10 and has grown since — e.g. total-page-weight
budgets in 3.20; SPEC.md is normative where they differ), what it
does not check, and where the checking models stop. It is the
honest companion to SPEC.md §13.13. If a claim here and SPEC.md
disagree, SPEC.md wins and this file is a bug.

Kelik's guarantees are compile-time: the compiler either proves
the property, rejects the program with a coded diagnostic (most
with a machine-applicable fix), or records the claim in the
proof record so `kelik verify` can recompute it from the shipped
file. Nothing here is a runtime monitor.

## 1. Typed DATA

**Checked**

- Every `RECORD` seed value against its `FIELD` declaration:
  type format (KL3077), required fields present and non-empty
  (KL3078), no undeclared fields (KL3079), `CHOICE`/`ENUM`
  membership (KL3081), no field set twice (KL3082).
- Field references in `DATATABLE FILTER` (value must fit the
  declared type, KL3083; unknown field KL3034), `SEARCH` and
  `SORT` (unknown field KL3066), `JOIN` (KL3063), and
  `DATASTATS SUM` (unknown or non-numeric field, KL3075). All
  carry did-you-mean fixes.
- `OWNER`, `PRIVATE` and `ENCRYPTED` fields cannot be seeded
  from source (KL3077): owner ids come from the backend, and
  private values must never exist as plaintext in a source file.
- Seeds are re-validated by `kelik db create`/`db migrate`
  before anything is written; an invalid seed aborts the
  command. Runtime record validation mirrors the same rules, so
  records created through the page are held to the schema too.
- A table with `RECORD`s but no `FIELD`s compiles (backwards
  compatibility) but warns KL3080: its records are unchecked.

**Not checked**

- Whether a `RELATION` target record exists. Only `seed-N`
  references resolve at compile time; other relation values are
  stored as-is (on Supabase they pass through to the foreign
  key, which may reject them at migration time).
- Per-record rendering templates. Kelik has no per-record
  custom row-template syntax, so there is no template field-use
  surface to check beyond the query props above.
- Records already stored in a backend. Editing a schema does
  not retro-validate stored data; `db migrate` seeds only
  tables it creates, and GitHub seeding never overwrites an
  existing `data/<table>.json`.
- `SEARCH` field types. Search matches `String(value)`, so any
  declared field is searchable; only unknown fields error.
- SQL seed INSERTs are idempotent (`on conflict do nothing` /
  `INSERT IGNORE`) but do not update a seed whose values changed
  after first seeding.

## 2. Accessibility proof

**Checked (compile time, diagnostics)**

- Missing `ALT` is an error (KL3014); heading order (KL3050),
  contrast (KL3051), small tap targets from explicit props
  (KL3052), landmarks (KL3053), accessible names (KL3054), and
  unusable form labels — `INPUT NAME` present but empty, blank
  or symbol-only (KL3084). A wholly missing `NAME` is KL3002.
  Contrast is **band-aware** (3.10.1): text and links are
  measured against the background they actually sit on —
  element-rule, class and inline backgrounds of ancestor bands
  (header/footer) seed the measurement, so a link colour that
  passes on the page background but fails inside a dark footer
  warns KL3051 instead of shipping unreadable. Footer links
  inherit the footer band colour by construction, the proof
  badge sits on the footer background with no seam, and the
  badge's size figure is derived from the proof record itself
  (verify recomputes it). Engine QA adds footer-contrast,
  credit-single, badge-bytes, badge-seam and a browser
  footer-render check.

**Checked (proof record, recomputed by `kelik verify`)**

- `a11y.alt`, `a11y.headings`, `a11y.contrast` as before, plus
  (v3.10) `a11y.tapTargets`, `a11y.formLabels` and the
  `a11y.checks` per-check summary. Tap targets and form labels
  are measured from the **emitted document**, not from author
  props. A missing or malformed a11y section fails verify at
  any version; tampering with any value fails recomputation
  and the build hash.

**Models and their limits — read before quoting the numbers**

- **HTML tap targets**: buttons and non-inline links, heights
  derived from the emitted CSS (font size × line height +
  vertical padding + borders, `min-height`/`height` floors),
  pass at ≥44px (43.95 tolerance for rounding). Links inside
  paragraphs, headings, list items, table cells and similar
  text containers are inline text links and excluded (WCAG
  2.5.8 exempts inline links). Widget chrome (carousel dots,
  modal/tab/playground controls) and the proof badge link are
  excluded. Controls rendered by the data runtime into the DOM
  (data-panel buttons) are not counted — they are not in the
  static document.
- **Canvas tap targets**: scene buttons and pill links measured
  with the canvas runtime's own metrics at desktop layout;
  plain links use their header/sidebar/flow context. The model
  mirrors the runtime code but is not a rendered-pixel
  measurement at every viewport.
- **Form labels**: a field counts as labelled with a non-empty
  `aria-label`, an `aria-labelledby`, a `<label for>` match, or
  a wrapping `<label>`. Hidden fields, the `botcheck` honeypot
  and toggle checkboxes are excluded. Label *quality* (is the
  text meaningful?) is KL3054's compile-time concern, not the
  proof's.
- **Contrast**: pairs are the theme's text/background
  combinations. A pair whose colours cannot be parsed (e.g. a
  gradient background) records `ok: null` and does not fail the
  contrast check — the proof says "not measurable", not
  "passes". Text over images is not measured.
- **KL3052 vs the proof**: KL3052 estimates from explicit author
  props only and is deliberately conservative; it can warn
  where the emitted CSS (e.g. the 48px button `min-height`)
  already passes the proof claim. The proof number is the one
  about the shipped document.
- **Canonical omissions**: `tapTargets`/`formLabels` are omitted
  only when the recomputed value is `[0, 0, true]`, and
  `checks` only when all five checks pass. Verify recomputes
  and compares against the canonical default, and the build
  hash covers the proof, so omitting a failing claim fails
  verification. The omissions exist so all-pass pages keep
  their pre-3.10 proof size.

Verify proves the record is truthful; it does not gate on WCAG
perfection. A page can verify PASS with a truthfully recorded
contrast failure — the compile-time diagnostics are where
authors are pushed to fix it.

## 3. Budget enforcement

**Checked**

- Byte budget (`BUDGET` / kelik.json `budget`): since 3.20 this
  caps **total page weight** — document bytes plus measured
  local subresources (images, fonts, CSS `url()`s, video) plus
  asset-manifest variant bytes. Exceeding it is a hard compile
  error (KL3022) naming the largest contributors; output is not
  emitted. A local file the build cannot measure fails KL3022
  when a budget is set — never silently counted as zero
  (behaviour change in 3.20). Near the limit (≥90% used) warns
  KL3023 with contributors. External file sizes are unknowable
  at build time: they count toward the request budget, not
  bytes. The proof record carries the weight claim and
  `kelik verify` recomputes it (page-weight claim).
- Request budget (`REQUESTS` / kelik.json `requestBudget`,
  v3.10): exceeding it is a hard error (KL3085) naming the
  offending URLs (3.20). Requests are
  counted exactly as the proof counts them: distinct absolute
  `http(s)` URLs in resource-loading positions (image/video
  sources). Anchor hrefs are navigation, relative resources
  are same-origin, and neither counts.
- The only opt-out is `RELAXED "reason"` (KL3088 without a
  reason). An exceeded-but-relaxed budget compiles with warning
  KL3086; the reason is recorded in the proof
  (`budgetRelaxed`/`requestBudgetRelaxed`), the budget tuple
  stays truthful (`false`), and verify honours the excess only
  with the reason present.
- Projects without budgets are unaffected. `stats.requests`
  keeps its legacy meaning (document + images); the proof-count
  figure is `stats.externalRequests`.

**Not checked**

- Requests the page makes at runtime beyond static resource
  URLs: form submissions, data-backend API calls, font loads
  from `@font-face` URLs in author CSS are not counted. The
  budget governs load-time external resources, not total
  network activity.
- Whether a `RELAXED` reason is a *good* reason. The compiler
  requires one to exist and records it; judging it is a human
  review step.

## 4. Form destination routing (taint basics)

**Checked**

- In a form with declared `DESTINATION`s (or any `SEND`), every
  `INPUT` field must route somewhere: no `SEND` is KL3089.
- Every `SEND` target must be a declared destination:
  undeclared is KL3090. `SEND` outside a form is KL3090.
- `DESTINATION` declarations are validated (KL3091): slug
  names, `"action"` reserved, endpoints `"web3forms"` or https
  (loopback http allowed). A destination receiving no fields
  warns (KL3092). With an `ACTION` also present, an implicit
  `"action"` destination covers that endpoint.
- The proof claims the routing (`forms.destinations`: name,
  endpoint host, field names); verify re-derives it from the
  emitted `data-destinations` attributes (and the canvas scene,
  which must agree with the mirror).
- At runtime each destination receives only its routed fields;
  success requires every destination to confirm 2xx.

**Not checked — the scope is deliberately narrow**

- This is **form fields → declared destinations** only. There
  is no general dataflow or taint analysis: values flowing
  through page content, DATA tables, or the visitor's own
  typing beyond form fields are out of scope.
- What an endpoint does after receiving a submission
  (forwarding, storage, third-party sharing) cannot be checked
  by a compiler and is not claimed.
- Routing requires the JavaScript runtime. A checked-routing
  form emits no native `action` attribute — a native post would
  send every field to one endpoint and break the checked
  routing — so with JavaScript disabled the form cannot
  deliver. It fails closed (no send) rather than leaking fields
  to the wrong endpoint.
- Forms without `DESTINATION`/`SEND` keep legacy single-endpoint
  behaviour and are not taint-checked; KL3041 still covers
  delivery configuration.

## 5. Strict value validation

**Colours (KL3093).** Everywhere a colour is accepted —
`COLOR`, `BACKGROUND`, borders, shadows, gradients, token
values at their use sites, class properties — the value must be
`#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, `rgb()`/`rgba()`/
`hsl()`/`hsla()` with valid components (comma or space/slash
syntax; out-of-range numerics are accepted because CSS clamps
them), or a CSS named colour. Invalid values error with a
repair fix (e.g. `#0B6E4` → `#0B6E44`) and never pass through
to CSS. `currentColor` is rejected: the canvas target cannot
resolve it. Gradient stops are validated individually.

**Lengths (KL3026).** Length-typed properties require a
supported unit (`px`, `%`, `em`, `rem`, `vw`, `vh`, `ch`;
unitless `0`; `fr` in ratios; `clamp()` supported). Common
unit spellings are repaired by the fix (`17pixels` → `17px`,
`percent` → `%`). Some properties are px-only (e.g. `GUTTER`,
`SPACING`, icon sizes); a bare non-zero number there gains `px`
in the fix. Unitless-allowed properties (`LINEHEIGHT`,
`WEIGHT`) keep accepting bare numbers.

**Local links (KL3094/KL3095).** A `LINK`/`ACCENT` target that
names a local page is checked against the known page set:

- **Project mode** (the page set is authoritative — `kelik
  build`, or a compile inside a project): a target outside the
  set is an **error** (KL3094) with a did-you-mean fix. The set
  includes `pages` entries with `"nav": false`.
- **Single-file mode** (only the file's own page is known): a
  sibling-page target warns **KL3095** — "could not be
  verified" — rather than erroring, because the page may exist
  outside the compile context. Compiling the same file inside
  its project upgrades the warning to a real check.
- External URLs, `mailto:`/`tel:`, protocol-relative URLs and
  `#anchors` are never existence-checked. Anchor *targets*
  (`#enquiry` pointing at a real element) are not verified.
  Asset paths (images, videos, scripts) are not page-checked.
  Extensionless targets count as pages only in project mode;
  query strings and fragments are stripped before matching.

## 6. The seeded-error trial

The benchmark trial seeds ten defects into a reference page
(unclosed block, malformed colour, unknown tag, missing alt,
unnamed input, two H1s, bad size unit, broken link, undefined
class, low contrast) and counts how many the compiler catches.
Before 3.10: **7/10** — the malformed colour, the bad size unit
and the broken link passed silently. After the fixes in §5:
**10/10**, regression-protected by `tests/seeded-errors.test.ts`
(the broken link is caught by KL3095 in single-file mode and
KL3094 in project mode; both are asserted). There is no
remaining seeded miss. The trial measures seeded-defect
detection on one reference page; it is not a claim about
arbitrary author errors.
