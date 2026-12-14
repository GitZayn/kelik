# Kelik AI Website Generation Engine

Kelik is not just a markup language. It is a complete **AI Website
Generation Engine**: an AI agent writes a structured business
brief, and the engine generates a multi-page website, repairs it
against the compiler's machine fixes, QA-checks it visually, and
deploys it — with verifiable proof at every step.

The compiler stays deterministic and LLM-free. The intelligence
lives in the agent that writes the brief and drives the loop; the
engine guarantees that whatever comes out compiles, verifies, and
passes measurable quality checks.

## The loop

```
brief.json ──validate──▶ generate ──▶ repair ──▶ QA ──▶ deploy ──▶ verify
   ▲                        │           │         │         │
   └──── owner facts ───────┴── TODO.md ┴─ fixes ─┴─ report ┘
```

| Step | CLI | API | Output |
| --- | --- | --- | --- |
| Validate | `kelik brief validate brief.json` | `validateBrief(brief)` | KB diagnostics by JSON path |
| Generate | `kelik generate --brief brief.json --out site` | `generateSite(brief)` | Complete Kelik project + TODO.md |
| Repair | `kelik repair site` | `repairProject(dir)` | Machine-fix log; clean compile |
| QA | `kelik qa site` | `qaProject(dir)` | qa-report.json/html + screenshots |
| Deploy | `kelik deploy --target vercel site` | `deployProject(dir, files, target)` | dist/ + publish steps |
| Verify | `kelik verify dist/index.html` | `verifyDocument(html)` | Proof claims recomputed |

`kelik tools` prints the MCP-style tool manifest (also checked in
as [engine-tools.json](engine-tools.json)) so MCP hosts and other
agents can register the loop as tools.

## Architecture

```
src/engine/
  brief.ts       brief schema + validation (KB diagnostics)
  packs.ts       industry packs: page blueprints + copy scaffolds
  generate.ts    brief → project (pure, deterministic)
  project-io.ts  file-map I/O + whole-project compilation
  repair.ts      compile → machine fixes → recompile loop
  qa.ts          static checks + headless-browser visual QA
  deploy.ts      Vercel / GitHub Pages deploy plans + execution
  manifest.ts    MCP-style agent tool manifest
  index.ts       public API
```

The engine works on a **file map** (project-relative path →
content) so generation, repair and QA are pure and testable
without disk; the CLI converts between disk and the map.
Compilation reuses the exact expansion resolvers the CLI uses
(INCLUDE, LAYOUT, tokens, project styles, PAGES nav), so engine
builds and `kelik build` agree byte-for-byte.

### Generation

Industry packs (`driving-school`, `trades`, `restaurant`,
`salon`, `generic-business`) define:

- **Page blueprints** — home, services, prices, about, contact
  with pack-specific labels/slugs (Lessons, Menu, Treatments…).
- **Section libraries** — hero, services grid, why-choose-us,
  reviews, areas, gallery, price table, contact form, CTA band.
- **Copy scaffolds** — headlines and paragraphs whose slots are
  filled only from brief facts.

A generated project contains `kelik.json` (layout, design tokens,
project styles, page list, form key), `layouts/main.kelik`
(sticky header with generated nav, footer, mobile call bar),
`styles.kelik` (card / review-card / cta-band classes),
`partials/cta.kelik`, one `.kelik` file per page with per-page
SEO titles/descriptions and a `BUSINESS` LocalBusiness schema
block, a working enquiry form (Web3Forms preset or any https
endpoint, honeypot included), `sitemap.xml`, `robots.txt`, the
normalised `brief.json`, and `TODO.md`.

**Honesty rule:** prices and facts come only from the brief. A
service without a price renders "Ask for a quote" and a `needed`
TODO; missing photos become flagged SVG placeholders; missing
reviews/hours/domain/form key become TODOs. The engine never
invents a price, a review, a rating or a founding year. Brand
colours pass through design tokens, and a brand colour that fails
WCAG AA contrast is darkened deterministically and reported.

**Determinism:** same brief → byte-identical project (sorted
JSON, fixed ordering, no timestamps). Regeneration overwrites —
edit `brief.json` and regenerate, or take ownership of the
generated `.kelik` files and stop regenerating.

### Repair

The compiler's diagnostics carry machine-applicable `fix` edits
(did-you-mean corrections, missing-property insertions,
unclosed-block closers, unsafe-URL neutralisation, …). Repair
compiles every page, groups fixes by target file (diagnostic
spans name INCLUDE partials, layouts and style files), applies
them in reverse document order, and recompiles — bounded rounds,
full per-iteration log. Diagnostics without fixes are reported,
never guessed at. This is the loop that lets an agent's output
either compile or fail fixably.

### QA

Deterministic thresholds, fixed in code:

- **Static:** compile-clean · proof verification · title 10–70
  chars · meta description · exactly one H1 · image alt text ·
  local image existence · internal links resolve · no empty
  sections · proof contrast pairs ≥ 4.5:1 · form deliverable
  (proof `forms.configured`) · LocalBusiness schema present.
- **Browser (headless Chromium):** screenshots at 1300×900 and
  390×844 · horizontal overflow ≤ 1px · tap targets ≥ 44px
  (controls and pill links; inline text links, honeypots and
  hidden toggles exempt) · broken images · console errors ·
  rendered empty sections. Skipped with a stated reason when no
  Chromium is available.

Reports land in `qa/qa-report.json` + `qa/qa-report.html` with
screenshots — evidence an agent or owner can inspect, not a
vibe judgement. QA catches measurable defects; it does not grade
design taste.

### Deploy

`kelik deploy --target vercel` builds `dist/` and runs the Vercel
CLI when installed (`vercel deploy dist --prod --yes`). The CLI
reads its own login or `VERCEL_TOKEN`; **Kelik never handles
tokens**. Without the CLI it prints the exact manual steps
(including the Vercel Drop route). `--target github-pages`
writes `.github/workflows/kelik-pages.yml` (build with Kelik,
publish via GitHub Actions) and the repository settings steps.
`--dry-run` prints the plan without writing or executing.

## Kelik Studio contract

Studio is the visual shell over this API — no engine logic lives
in the UI:

1. **Brief form** — fields map 1:1 to the brief schema;
   `validateBrief` diagnostics render inline by JSON path.
2. **Generate** — `generateSite(brief)` returns the file map;
   Studio writes it to the project store.
3. **Preview** — `buildProject(files)` compiles pages; Studio
   serves the HTML (or the canvas target) in an iframe.
4. **Edit** — Click-to-Edit (`--edit`) for text; brief edits +
   regenerate for structural changes; `repairProject` after any
   manual source edit.
5. **QA panel** — `qaProject` checks + screenshots rendered as a
   checklist; TODO.md items become owner tasks.
6. **Deploy** — `deployProject` with the owner's Vercel/GitHub
   account connected outside Kelik (OAuth in Studio, CLI locally).

## Roadmap

- **Studio UI** — brief form, live preview, QA panel, deploy
  button (engine API is ready; UI is the next milestone).
- **Hosting** — one-click publish on Kelik-managed hosting with
  custom domains, built on the deploy step.
- **More packs** — estate agents, gyms, clinics, e-commerce
  brochure sites; pack authoring guide for third parties.
- **Brief enrichment** — agents may draft briefs from a
  business's existing public pages, with every fact cited back to
  its source before generation.
- **Visual diffing** — QA screenshot diffs between regenerations
  so owners see exactly what changed.

## Honest limits

- Generation quality is bounded by the brief. Thin briefs produce
  correct, plain sites with long TODO lists — by design.
- Pack copy is a starting point for owner review, not finished
  marketing copy. Specific claims are never generated.
- Kelik targets brochure/lead-generation sites and guaranteed
  shops (spec 3.17–3.19). Very large catalogues and complex web
  apps remain framework territory (Kelik Data covers
  small-business records: orders, bookings, enquiries).
- Deploy depends on external accounts (Vercel/GitHub). The
  engine prepares and verifies everything up to that step.


## Design-thinking stage (3.20.45)

Before generating, the engine analyses the brief — industry signals
in the name, tagline, description and services, audience, tone,
price level, reviews and location — and chooses a design plan:
palette, typography (system stacks, no external download), hero
layout (split / centred / dark-band), section order, card/button
shape and density. Thirteen archetypes (driving, restaurant, café,
barber, salon, fitness, cleaning, trades, legal, health, tech,
retail, pet services) plus a name-derived fallback. A plan that
scores generic is iterated before generation. Owner brand colours
always override the planned palette.

Uniqueness rule: every user's design must be different. Each plan
is varied deterministically from the business's own details and
carries a fingerprint (hash of palette+layout+type+order only — no
private data). Pass already-issued fingerprints as
`brief.design.avoidFingerprints` and generation re-varies until
different. The only allowed repeat is explicit reference mode
(`brief.design.reference`), when the user supplied that website as
a reference. The plan and its reasoning are returned by
`kelik_generate` and written to `design.json` in the project.
