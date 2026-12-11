# Kelik Brief Builder — Create Website wizard

The friendly web-form front door to the Kelik AI Website
Generation Engine. Briefs are never given in a terminal (images
cannot be submitted there): owners answer plain questions, drag
in photos, pick colours, and press **Create my website**.

## Run it

```bash
kelik brief                 # http://localhost:4318
kelik brief --port 4319 --out ~/my-sites
```

Open the address in any browser — phone included. One command is
the only terminal use; everything after that is the web form.
Ctrl+C stops the server. The server binds 127.0.0.1 only.

In Kelik Studio, this wizard is the **Create Website** section
(first-run onboarding steps 2–5). Standalone and embedded use the
same sections and the same progress model — see
`src/brief-builder/sections.ts` and `docs/BRIEF.md`.

## What's here

| Path | What |
| --- | --- |
| `src/brief-builder/` (repo root `src/`) | The implementation: `images.ts` (magic-byte sniffing, safe names), `model.ts` (form→brief, plain diagnostics, contrast), `sections.ts` (Studio interface + shared progress), `pipeline.ts` (generate→build→verify→QA), `server.ts` (localhost API), `wizard.ts` (the screens) |
| `demo.mjs` | Drives the real wizard in a headless browser with a sample gym brief + photos |
| `demo/pulse-fitness/` | The generated demo project (brief.json, sources, dist/) |
| `screenshots/` | Every wizard step + generated site at 1300 / 390 / 320 |
| `static/index.html` | Static-hostable copy of the wizard markup (needs the localhost API behind it) |

## Demo

```bash
npm run build
node brief-builder/demo.mjs
```

Creates the Pulse Fitness gym site through the actual form
(3 photos, logo, review, effects on) and screenshots each step.

## Rules the wizard keeps

- Prices and reviews come only from the owner — never invented;
  missing facts become a plain “still to add” list.
- Photos are magic-byte checked (renamed non-images and SVG are
  rejected), stored under safe generated names, and re-encoded
  into responsive variants by the asset pipeline.
- Colour choices are checked with the engine's own contrast
  logic; the owner sees the same adjustment generation will make.
- A site is reported ready only when every page builds and
  passes `kelik verify`.
