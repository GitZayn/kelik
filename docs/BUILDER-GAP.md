# Builder gap audit — honest list and roadmap

Written 2026-12-13 after owner feedback: "Builder mein CSS ka option
nahi hai, boht kaam baaki hai." He was right. This document is the
honest inventory: what Builder has today, what mature page builders
have that Kelik Builder does not, and the order we close the gap.
Nothing here is marketing copy; do not quote it on the website.

## What existed before 3.20.9

- Block palette (17+ blocks), drag/click to add, drag to reorder,
  duplicate, remove, undo/redo (hosted: Ctrl+Z; editor: buttons).
- Click a block, edit its texts and image alt.
- Style: background, text colour, padding, alignment — container
  blocks only. Hosted had desktop/tablet/mobile values for those
  four; editor had desktop only.
- Own classes + id per element, scoped custom CSS per page
  (`.class { … }`, 14 supported properties).
- Publish gate: compile + verify + contrast checks before live.

That is a block editor with four style controls. A mature builder's
property panel has hundreds of controls. The gap is real.

## Shipped in 3.20.9 (this release)

CSS panel per element in **both** Studios, one shared model
(`CSS_PANEL_GROUPS` in `src/builder/studio-core.ts`):

- **Device tabs: Desktop / Tablet / Mobile / Hover** — every value
  is per device; clearing removes it for that device only.
- **Spacing:** padding, margin, margin top/bottom.
- **Typography:** font family, size, weight, line height, letter
  spacing, alignment, text transform, font style.
- **Colours & background:** background + text colour with pickers,
  live contrast verdict.
- **Size & layout:** width, max width, height, min height, gap,
  display, overflow.
- **Border & shadow:** border, border radius, shadow preset.
- **Effects & stacking:** opacity, z-index, reveal animation.
- **Navigator (layers)** tree inside every block; **Copy/Paste**
  block after any block, across pages.
- **Custom CSS per element** (declarations only, per device) next to
  the existing per-page scoped custom CSS, which now accepts the
  wider property set (margins, font, max-width, box-shadow, opacity,
  display, gap, overflow, z-index, per-side borders).
- New compiler props so controls actually emit CSS: `OPACITY`,
  `MAXWIDTH`, `ZINDEX` (grammar, parser, codegen, tests).

## Shipped in batch 2 (3.20.10, combined parity release)

- **Nested element editing:** headings, buttons, images and
  containers inside a section are selectable in the navigator and by
  clicking them on the canvas; the CSS panel, class/id, element CSS
  and visibility all apply to the selected element per device
  (desktop instance props, tablet/mobile/hover via its own generated
  studio-* class). Tab/accordion items carry no style props and say
  so instead of pretending.
- **Navigator eye:** every row shows per-device visibility; the eye
  toggles the device tab you are on. Visibility toggles also sit in
  the panel (desktop/tablet/mobile).
- **Per-side spacing:** padding/margin top-right-bottom-left as four
  linked fields with a unit picker (px/%/em/rem/vw, margin auto).
  New props PADDINGTOP/RIGHT/BOTTOM/LEFT.
- **Background image panel:** URL + media picker (editor: media
  library; hosted: images already on the page), size, position,
  overlay wash, alt text — per device, including a different image
  on mobile (class-variant background-image layer stack).
- **Flex/grid controls:** direction, justify, align-items, wrap,
  gap, visual column-ratio presets + ratios field, columns vertical
  align. New props DIRECTION, ALIGNITEMS; JUSTIFY/WRAP widened.
- Leaf block form (`H1`/`P`/… with `TEXT`) now accepts any style
  prop line, so nested text elements style like containers.
- Tests: `tests/builder-batch2.test.ts` checks emitted CSS per
  device for every control above.

## Shipped in 3.20.11

Navigator rename/lock, style-only paste, classes manager, transitions/transforms, animation timing, position controls, history panel, inline canvas editing, drag between containers, QUERY loop block, template/site editor, font library, booking reminders, Appearance section, Dashboard home, Posts admin depth, custom content types/taxonomies/fields, media edit, theme install/child/preview, 41 palette blocks. Honest remainder: docs/FEATURE-CHECKLIST.md.

## Still missing — the honest gap, prioritized

### P1 — next (owner-visible basics)

2. **Navigator rename / lock** (structure, hide/eye and
   jump-to-element shipped in batch 2; rename and lock remain).
3. **Style-only paste** (block copy/paste shipped in 3.20.9).

### P2 — design system depth

8. ~~**Global styles screen**~~ — shipped 3.20.10 (site tools:
   colours, fonts, headings, buttons, contrast warnings, live
   preview in both Studios). Honest limit: no spacing-scale or
   per-block-type style editor yet; it writes tokens/STYLES, it is
   not a free-form theme editor.
9. ~~**Reusable sections/templates library**~~ — shipped 3.20.10
   (patterns library: save section, insert anywhere, starter
   packs, import/export; synced blocks edit-everywhere with
   detach). Honest limit: patterns are Kelik source fragments —
   no pattern marketplace, no template/template-part editing of
   header/footer/sidebar as Builder templates yet.
10. **Style presets / classes manager:** see, rename, edit, delete
    classes; see where a class is used.
11. **Hover/active/focus** beyond one hover tab: transitions,
    transform (scale/translate), cursor.
12. **Animations:** entrance presets with duration/delay (language:
    REVEAL fade/slide/zoom exists; no timing controls), parallax.
13. **Position controls:** relative/absolute, top/left offsets
    (language has ANCHOR overlays only — needs language work first).

### P3 — workflow parity

14. **History panel:** named undo steps, jump to any point (today:
    undo/redo buttons only; version history exists at publish level).
15. **Responsive preview widths** beyond phone/desktop (tablet,
    custom width, zoom), and editing while previewing that device.
16. **Inline text editing** on the canvas (today: side-panel fields).
17. **Drag elements between containers / into columns**, resize
    handles on canvas.
18. **Keyboard shortcuts** list + more shortcuts (duplicate, delete,
    copy/paste style).
19. **Find/replace, spellcheck, word count** in text editing.
20. **A/B variants, popups, sticky bars** as Builder blocks.

### Language gaps behind panel gaps

- No general `position`/`top`/`left` props (POSITION means
  object-position), no `transform` except LIFT, no transition prop,
  no flex-direction/justify-content props beyond COLUMNS specials.
  Panel controls for these need spec + compiler work first — a
  control that emits nothing is worse than a missing control.

## Also shipped in 3.20.10 (outside Builder, same release)

Site tools (patterns, synced blocks, global styles, menus,
widgets, site settings, permalinks/redirects), users/roles/
capabilities, comments moderation, posts/media depth, whole-site
export/import, SEO screen, booking, form builder depth, content
REST API with scoped keys, and site health — both Studios.
Honest limits: booking takes no card data and sends no reminders
by itself (owner endpoint / honestly unconnected); the content
API is the Studio-model API, not a public hosted endpoint until
the website's backend serves it; site health reports "unknown"
for anything it cannot verify (SSL expiry, www redirect, MFA
coverage) instead of faking passes; import writes site files
only — the selected database never moves; comments/users live in
the website's own database or the labelled local-only mode, there
is no central account system. Still not done: navigator rename/
lock, style-only paste, classes manager, transitions/transforms,
animation timing, position controls, history panel, inline canvas
text editing, drag between containers, query-loop block, template
editing, font library, multisite (deliberately never).

## Rules while closing the gap

- Both Studios same release, same model — hosted never ahead.
- Every control must compile to real CSS and be covered by a test
  that checks the emitted output, per device.
- Risky actions keep English risk alerts; publish stays
  verify-gated; custom CSS stays scoped and refused when unsafe.
- Screenshot proof desktop + 390 for every Builder change.
