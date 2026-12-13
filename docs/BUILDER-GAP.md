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

## Still missing — the honest gap, prioritized

### P1 — next (owner-visible basics)

1. **Nested element editing.** Builder selects top-level blocks only;
   headings, buttons, images inside a section cannot be selected and
   styled individually. Mature builders edit every element. This is
   the single biggest gap.
2. **Navigator / layers tree** with nested structure, rename, hide,
   lock, jump-to-element.
3. **Copy / paste** blocks (within page, across pages, style-only
   paste). Duplicate exists; clipboard does not.
4. **Per-side spacing controls** (padding/margin top-right-bottom-left
   as four linked fields) and unit pickers (px/%/em/rem/vw).
5. **Background image controls in panel** (image picker, size,
   position, overlay) — language supports it, panel does not.
6. **Flex/grid controls:** direction, justify, align-items, wrap,
   column ratios as visual controls (language: RATIOS/VALIGN/JUSTIFY/
   WRAP/GAP exist, panel exposes only gap/display).
7. **Visibility per device** as a toggle (language: HIDE, DISPLAY
   none works via panel; needs a plain-language switch + navigator
   eye).

### P2 — design system depth

8. **Global styles screen:** site colours, fonts, heading sizes,
   button style, spacing scale — edit once, apply everywhere
   (language: tokens + STYLES exist; no Studio screen).
9. **Reusable sections/templates library:** save a section, insert it
   on any page; starter section packs (hero, pricing, FAQ, CTA).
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

## Rules while closing the gap

- Both Studios same release, same model — hosted never ahead.
- Every control must compile to real CSS and be covered by a test
  that checks the emitted output, per device.
- Risky actions keep English risk alerts; publish stays
  verify-gated; custom CSS stays scoped and refused when unsafe.
- Screenshot proof desktop + 390 for every Builder change.
