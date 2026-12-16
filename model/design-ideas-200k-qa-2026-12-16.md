# Design ideas 200k — training/QA report (2026-12-16)

Source: Zain's `design_ideas_1_hs7w.txt` — 200,000 lines, exactly
200 businesses × 10 pages × 10 styles × 10 palettes (combinatorial,
no labels). Used as design-direction test cases, not as model
training rows: the fix is in the design engine's rules.

## Baseline (before)

Sample ideas were ignored: "Gym: home page, bold brutalist style,
black and white with red palette" produced a generic editorial
green design; dental/law/florist/software ideas likewise lost
their style and palette, and single-keyword businesses (gym,
dental) fell to `generic-business`.

## What was taught

- `DESIGN_STYLES` (10): Swiss grid, editorial magazine, minimal
  monochrome, warm handmade, bold brutalist, soft rounded, retro
  1970s, high-contrast dark, photo-led, illustration-led — each a
  full system (hero, type pairing, shape, radii, density, imagery
  treatment).
- `DESIGN_PALETTES` (10): navy/amber, forest/cream, charcoal/lime,
  terracotta/sand, black/white/red, teal/coral, plum/blush,
  cobalt/white, olive/mustard, slate/sky — applied exactly, never
  hue-shifted by uniqueness varying. Owner brand colours still win.
- `DESIGN_PAGE_FOCUS` (10): home, booking/enquiry, pricing,
  services, admin dashboard, customer portal, mobile app home,
  checkout/payment, onboarding, contact — section order,
  composition and lead emphasis per page.
- `parseDesignDirection` reads exact named phrases from
  `brief.design.{style,palette,pageFocus}` or the user's request
  words; ordinary words ("warm, soft service") do not trigger.
- Industry detection: keyword sets expanded for the 200
  businesses, 5 new archetypes (education, hospitality-events,
  automotive-logistics, property-home, farm-outdoor), specific
  phrases outrank generic words ("dog grooming" > "salon"),
  request text is a signal, single strong keyword is enough.

## QA (sandbox, labelled)

- Stratified sample of the actual file: 220 ideas covering all
  200 businesses, 10 styles, 10 pages — style applied 220/220,
  palette exact 220/220, page focus 220/220, ink/paper contrast
  ≥4.5 in 220/220.
- All 200 businesses map to a real industry archetype (0 generic;
  last gap was "Nail studio", fixed).
- 24 diverse full sites generated from sampled ideas: 24/24 ok,
  design.json carries the requested style.
- Unit tests: `tests/design-ideas-200k-2026-12-16.test.ts` 10/10,
  including all 100 style×palette combinations; design-archetypes,
  engine-design and engine-rendering-design suites still pass
  (40/40 together).

## Honest limits

- Page focus steers section order/emphasis of the generated site;
  admin dashboard / customer portal / checkout / mobile app screens
  are not yet distinct app screens in the generator.
- Visual proof on Zain's PC (generate one, look at it) still owed.
- No version bump / push here — parent bundles into the live flow.
