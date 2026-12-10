# Engine demo — brief → website

A worked example of the Kelik AI Website Generation Engine
(spec 3.6): a fictional driving school's brief becomes a complete,
verified, QA-checked website. Everything in this folder was
produced by the commands below — no hand edits except the three
deliberately seeded errors the repair loop then fixed.

## The loop

```sh
# 1. Validate the brief (business facts only)
node dist/cli.js brief validate examples/engine-demo/brief.json
# -> Brief OK: "PassFirst Driving School" (driving-school)

# 2. Generate the project
node dist/cli.js generate --brief examples/engine-demo/brief.json \
  --out examples/engine-demo/site
# -> 5 pages (home, lessons, prices, about, contact), layout,
#    tokens, classes, working Web3Forms form, LocalBusiness
#    schema, sitemap.xml, robots.txt, TODO.md

# 3. Repair (three errors were seeded into site/ to prove the loop:
#    TARGET "htmll", CLASS "crad", TYPE "EMIAL")
node dist/cli.js repair examples/engine-demo/site --json
# -> 3 fixes applied (KL3024, KL3043, KL3008); see repair-log.json

# 4. QA — static checks + headless-browser visual checks
node dist/cli.js qa examples/engine-demo/site --out examples/engine-demo/qa
# -> QA PASS: 98 passed, 0 failed (qa/qa-report.html + screenshots)

# 5. Build + verify proofs
node dist/cli.js build examples/engine-demo/site
node dist/cli.js verify examples/engine-demo/site/dist/index.html
# -> all proof claims hold

# 6. Deploy (dry run here; Vercel CLI or GitHub Pages in real use)
node dist/cli.js deploy --target vercel examples/engine-demo/site --dry-run
```

## What's in here

- `brief.json` — the input: name, type, areas, contact, services
  with real prices, hours, photos, reviews, brand colours, form
  key, domain. (Fictional business; the Web3Forms key is a demo
  placeholder — a real site uses the owner's own key.)
- `site/` — the generated Kelik project: `kelik.json` (tokens,
  layout, pages), `layouts/main.kelik`, `styles.kelik`,
  `partials/cta.kelik`, five `.kelik` pages, `TODO.md`, and
  `dist/` with the compiled HTML.
- `repair-log.json` — the repair loop's JSON log for the three
  seeded errors.
- `qa/` — `qa-report.json`, `qa-report.html`, and screenshots of
  every page at 1300px and 390px.

## What the engine refused to invent

The brief has no GA4 ID and its photos are placeholders, so
`site/TODO.md` flags exactly those items for the owner. Prices,
reviews and areas on the site are the brief's, word for word.
