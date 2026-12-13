# Builder usability audit — internal only (v3.20.14, 2026-12-13)

Read-only audit of Builder depth against the familiar drag-drop page
builder benchmark. Internal document: do not quote on the website or
in public copy, and public copy never names competitors.

## Headline

The CSS panel is no longer the gap it was before 3.20.9. One shared
model drives both Studios: `CSS_PANEL_GROUPS` in
`src/builder/studio-core.ts:1537` — **10 groups, 49 fields**, rendered
by `studio/builder.js` (hosted) and served to the editor Studio via
`src/editor/api.ts:3291` (`cssGroups`). Palette: **69 blocks**
(`BLOCK_PALETTE`, `src/builder/kelik-builder.ts:68`), drag or click to
add, drag to reorder, drag elements into containers, click-to-select
and double-click inline text edit on the canvas
(`studio/builder.js:519,669,716,1430` approx). Panel is split
Content / Style / Advanced, with five basic groups open and the rest
under "More style options" (`studio/builder.js:1188`) — good for a
simple start, but history, classes, fonts and custom CSS all sit in
Advanced, so discoverability is the usability cost.

## Matrix: present / partial / missing

| Area | State | Evidence / honest limit |
|---|---|---|
| Spacing per side | **Present** | Padding + margin, four linked side fields + unit picker (px/%/em/rem/vw, margin `auto`): `studio-core.ts:1542,1671,1704`, UI `builder.js:1061,1347`. No vh/clamp, no slider/scrub. |
| Typography | **Partial** | 8 fields: family, size, weight, line height, letter spacing, align, transform, style (`studio-core.ts:1549`). Family/size/line-height are free text (no per-element font picker or unit control; font library in Advanced applies page-level body/heading only, `builder.js:866`). Align has no justify. No text-decoration, word-spacing, text-shadow. |
| Colours | **Partial** | Background + text colour, picker + text, live contrast verdict (`studio-core.ts:1563`, `builder.js:1045`). No gradient picker in panel (language `EFFECT GRADIENT` exists, not a panel control), no separate link colour, no global-swatch picker in panel (global styles live elsewhere). |
| Background | **Partial** | Image URL + pick-from-page-images, alt, size (cover/contain/auto), position presets, overlay wash, per device (`studio-core.ts:1570`). No repeat, no attachment/parallax toggle, no gradient overlay, no focal-point drag. |
| Border | **Partial** | One free-text shorthand + one radius field (`studio-core.ts:1624`). Language supports per-side borders (`BORDERTOP`… in `CSS_PROP_MAP`, `studio-core.ts:1445`) but panel has no width/style/colour split, no per-side, no per-corner radius. |
| Shadow | **Partial** | Select only: none/soft/card (`studio-core.ts:1628`). Language accepts explicit shadows (`src/grammar.ts:167`, `src/semantic.ts:829`) — panel exposes no x/y/blur/spread/colour/inset controls. No text shadow. |
| Size & layout, flex/grid | **Present** | Width/max-width/height/min-height/display/overflow; direction/justify/align-items/wrap/gap/column-ratio presets/vertical align (`studio-core.ts:1584,1596`). No min-width, aspect-ratio, grid-template editor, order, align-self. |
| Effects & motion | **Present** | Opacity, z-index, reveal + duration/delay, transition, scale/rotate/translate X/Y, cursor (`studio-core.ts:1632,1641`). No filter/blur, blend mode, clip-path, transform-origin. |
| Position | **Present** | Static/relative/absolute/fixed/sticky + four offset fields (`studio-core.ts:1653`). |
| Responsive desktop/tablet/mobile | **Present** | Every field is per device: desktop writes instance props, tablet/mobile write generated class variants; empty = inherit (`studio-core.ts:1714,1725`). Device tabs `builder.js:1172`; preview widths desktop/tablet/mobile-390 (`studio/index.html:108`); per-device visibility eye (`studio-core.ts:1900` approx, `builder.js:1190`). Limits: fixed breakpoints only (language ≤760 / 761–1024), no custom width, zoom, or widescreen/laptop tier. |
| Hover | **Present, states partial** | Hover is a fourth tab applying the same 49 fields (`builder.js:1177`, `CssPanelDevice` `studio-core.ts:1715`). No active/focus tabs in panel, though language classes support ACTIVE/FOCUS variants (`src/grammar.ts:489`) and `FOCUSCOLOR` exists — unreachable from the panel. |
| Custom CSS | **Present, deliberately scoped** | Per-element declarations per device (`applyElementCss`, `studio-core.ts:1785` approx) + per-page `.class { … }` (`applyCustomCss`, `studio-core.ts:1465`), both in Advanced (`builder.js:1210` approx). Allowlist of ~45 properties (`CSS_PROP_MAP`); `!important`, `@import`, external `url()`, global/element selectors refused. No pseudo-classes or media queries inside custom CSS. This is a safety feature, but it is narrower than benchmark free-form CSS. |
| Navigator | **Partial** | Nested tree per block: select any element, rename, lock, per-device eye, drag into containers (`listNavigator` `studio-core.ts:1947` approx; UI `builder.js:519`). It renders inside each block card, not as one global layers panel; no collapse/expand, no search/filter — long pages will feel heavy. Copy/paste block and copy/paste style-only both present (`builder.js:475,830`). |
| History | **Present** | Undo/redo buttons + Ctrl+Z / Ctrl+Shift+Z (`BuilderHistory`, `kelik-builder.ts:1263`; `builder.js:297,377`), named "Session steps" panel with jump-to-step and coalescing (`src/studio/builder-remaining.ts:931`, UI `builder.js:838`). Limits: session steps are in-memory per page-open (reset on page switch, `builder.js:337`) and buried in Advanced; saved-version publish/rollback is separate and persisted (`kelik-builder.ts:1501`, `builder.js:198`). |
| Canvas direct manipulation | **Partial** | Click select, inline text edit, drag reorder/into containers. No resize handles, no drag-to-position, no spacing drag handles on canvas. |

Tests backing the panel: `tests/builder-css-panel.test.ts`
(per-device independence, clearing, refusals, custom CSS, navigator),
`tests/builder-batch2.test.ts`, `tests/builder-palette-blocks.test.ts`.

## Simple start: describe / import URL — what exists today

**Describe-it start: structured brief, not a free-text prompt.**
- `kelik brief` — Create Website wizard (web form + photo upload):
  business → services & prices → photos & reviews → look & create
  (`src/brief-builder/wizard.ts`, form model `src/brief-builder/model.ts:46`;
  CLI help `src/cli.ts:179`). Embedded in Studio onboarding too.
- `kelik brief validate <brief.json>` + `kelik generate --brief <brief.json> --out <dir>`
  (`src/cli.ts:180-182`) — same brief contract, deterministic output.
- Hosted Studio "Brief → Generate" modal: name, type, tagline, city,
  areas, phone, email, services (`name | price` lines), tone →
  `generateSite` (`studio/index.html:195`, `studio/app.js:3315`).
  Note this modal is thinner than the full wizard (no photos, reviews,
  brand colours, description field).
- `kelik new <template>` scaffolds (business/restaurant/portfolio/
  landing, `src/cli.ts:195`); `kelik voice --transcript` turns
  spoken-style commands into source (`src/cli.ts:160`).
- **Missing:** a single "describe your site in a sentence" box. The
  brief has a `description` field inside the form, but nothing parses
  free text into a brief.

**Import-from-URL: does not exist for arbitrary websites.**
No command or Studio flow fetches/scrapes/clones a live site URL
(searched `src/`, `studio/`, CLI help). Closest existing capabilities:
- `kelik figma <file-url-or-key>` — design-file import with the
  owner's own token (`src/cli.ts:197`).
- Migration import from files: WordPress-style WXR export or saved
  HTML pages, plan-first, media listed for re-upload and **never
  fetched** from the old site (`src/studio/migration-import.ts:1-22`).
- Whole-site Kelik export/import (`src/studio/site-transfer.ts`).

So "paste your current website address and we rebuild it" would be
new work: fetch + extract (name, services, contact, photos) into a
brief, then generate — the brief/generate half already exists.

## Priority gaps (owner-visible first)

1. Border/shadow controls: split width/style/colour, per-side,
   per-corner radius, shadow x/y/blur/spread/colour — language
   already emits all of it; panel-only work.
2. Typography picker depth: per-element font picker + size/line-height
   unit controls; justify + text-decoration.
3. Active/focus state tabs beside Hover (language variants exist).
4. Gradient background control; background repeat.
5. Global navigator panel with collapse + search; move Session steps
   out of Advanced.
6. Describe-in-a-sentence start and import-from-URL (brief extraction)
   — biggest simple-start wins, both feed the existing engine.
7. Canvas resize/spacing handles; custom preview width.

Note: `docs/BUILDER-GAP.md` "still missing" list is stale (several
items shipped in 3.20.11+); this file supersedes it for Builder depth.
